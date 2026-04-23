import store from "@/store";
import { getUserInfo } from "@/apis/module/user";
import { userProjects } from "@/apis/module/login";
import { createFamily } from "@/apis/module/common";

type AnyRecord = Record<string, any>;

type EnsureUserInfoOptions = {
  force?: boolean;
  fallbackPhone?: string;
  fallbackNickname?: string;
};
type EnsureProjectOptions = {
  force?: boolean;
};

let pendingRequest: Promise<AnyRecord | null> | null = null;

function firstNonEmpty(...values: Array<any>): string {
  for (const value of values) {
    if (typeof value === "string") {
      const trimmed = value.trim();
      if (trimmed) {
        return trimmed;
      }
    }
  }
  return "";
}

function isPlainObject(value: any): value is AnyRecord {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function unwrapPayload(raw: any): AnyRecord {
  let current = raw;
  while (isPlainObject(current) && isPlainObject(current.data)) {
    current = current.data;
  }
  return isPlainObject(current) ? current : {};
}

function extractRole(info: AnyRecord): string | number | undefined {
  if (!info) {
    return undefined;
  }
  if (info.role) {
    return info.role;
  }
  if (Array.isArray(info.roles) && info.roles.length > 0) {
    const firstRole = info.roles[0];
    return (
      firstRole?.id ??
      firstRole?.roleID ??
      firstRole?.roleId ??
      firstRole?.roleCode ??
      firstRole?.code
    );
  }
  return undefined;
}

export function normalizeUserInfo(
  raw: AnyRecord = {},
  {
    phone: fallbackPhone,
    nickName: fallbackNickname,
  }: { phone?: string; nickName?: string } = {}
): AnyRecord {
  const phone = firstNonEmpty(raw.phone, raw.mobile, raw.tel, fallbackPhone);
  const userName = firstNonEmpty(
    raw.userName,
    raw.username,
    raw.account,
    phone
  );
  const nickName = firstNonEmpty(
    raw.nickName,
    raw.nickname,
    raw.realName,
    raw.realname,
    raw.name,
    fallbackNickname,
    userName,
    phone
  );
  const realname = firstNonEmpty(
    raw.realname,
    raw.realName,
    raw.name,
    raw.nickName,
    raw.nickname
  );
  const headImg = firstNonEmpty(
    raw.headImg,
    raw.avatar,
    raw.headimage,
    raw.headimgurl
  );

  // ========== 参考调试工具的字段映射，确保上报格式正确 ==========
  // 性别字段映射：支持 gender/sex，转换为 1=男, 2=女
  let sex = raw.sex;
  if (typeof sex === 'undefined') {
    if (typeof raw.gender === 'number') {
      // 假设 0=女, 1=男 的格式需要转换为 1=男, 2=女
      sex = raw.gender === 1 ? 1 : raw.gender === 0 ? 2 : undefined;
    } else if (typeof raw.gender === 'string') {
      const g = String(raw.gender).trim();
      if (g.includes('男')) sex = 1;
      else if (g.includes('女')) sex = 2;
    }
  }
  // 确保性别是数字类型
  if (typeof sex === 'string') {
    sex = Number(sex);
  }

  // 生日字段映射：保留原始格式（年月日时分秒）
  const birthday = firstNonEmpty(
    raw.birthday,
    raw.birthDate,
    raw.dob,
    raw.dateOfBirth
  );

  // 民族字段映射
  const nation = firstNonEmpty(
    raw.nation,
    raw.nationality,
    raw.ethnic
  );

  // pubTags 对象：参考调试工具的格式，包含备用字段
  // 优先使用已有的 pubTags，否则从 raw 的其他字段构建
  let pubTags = raw.pubTags;
  if (!pubTags || typeof pubTags !== 'object') {
    pubTags = {};
  }
  // 确保 pubTags 包含必要的字段
  if (typeof pubTags.sex !== 'number' && typeof sex === 'number') {
    pubTags.sex = sex;
  }
  if (!pubTags.birthday && birthday) {
    pubTags.birthday = birthday;
  }
  if (!pubTags.nation && nation) {
    pubTags.nation = nation;
  }
  // 如果 raw 中有 tags 且包含这些字段，也合并进来
  if (raw.tags && typeof raw.tags === 'object') {
    if (typeof pubTags.sex !== 'number' && typeof raw.tags.sex !== 'undefined') {
      pubTags.sex = Number(raw.tags.sex);
    }
    if (!pubTags.birthday && raw.tags.birthday) {
      pubTags.birthday = raw.tags.birthday;  // 保留原始格式
    }
    if (!pubTags.nation && raw.tags.nation) {
      pubTags.nation = String(raw.tags.nation);
    }
  }

  return Object.assign({}, raw, {
    phone,
    userName,
    nickName,
    realname,
    headImg,
    sex,        // 性别：1=男，2=女
    birthday,   // 生日：YYYYMMDD
    nation,     // 民族
    pubTags,    // 备用字段对象
  });
}

export function saveUserInfo(info: AnyRecord): AnyRecord {
  const payload = isPlainObject(info) ? info : {};
  if (
    !payload.realname &&
    payload.nickName &&
    payload.nickName !== payload.userName
  ) {
    payload.realname = payload.nickName;
  }
  store.commit("$uStore", { name: "userInfo", value: payload });

  const role = extractRole(payload);
  if (role) {
    store.commit("$uStore", { name: "ithingsUserRole", value: role });
  }
  return payload;
}

export function getStoredUserInfo(): AnyRecord | null {
  const current = store.state["userInfo"];
  if (isPlainObject(current)) {
    return current;
  }
  return null;
}

export function hasBasicProfile(info: AnyRecord | null | undefined): boolean {
  if (!isPlainObject(info)) {
    return false;
  }
  return Boolean(firstNonEmpty(info.nickName, info.userName, info.phone));
}

export async function ensureUserInfo(
  options: EnsureUserInfoOptions = {}
): Promise<AnyRecord | null> {
  const { force = false, fallbackPhone, fallbackNickname } = options;
  const existing = getStoredUserInfo();

  if (!force && hasBasicProfile(existing)) {
    if (fallbackPhone && (!existing || !existing.phone)) {
      const merged = normalizeUserInfo(existing || {}, {
        phone: fallbackPhone,
        nickName: fallbackNickname,
      });
      if (Array.isArray(existing?.roles)) {
        merged.roles = existing.roles;
      }
      return saveUserInfo(merged);
    }
    return existing;
  }

  const token = store.state["ithingsToken"];
  if (!token) {
    if (fallbackPhone) {
      const fallback = normalizeUserInfo(existing || {}, {
        phone: fallbackPhone,
        nickName: fallbackNickname,
      });
      return saveUserInfo(fallback);
    }
    return existing;
  }

  if (!pendingRequest) {
    pendingRequest = (async () => {
      try {
        const resp: AnyRecord = await getUserInfo({ withRoles: true });
        const payload = unwrapPayload(resp);
        const infoSource = isPlainObject(payload.info)
          ? payload.info
          : payload;
        const info = normalizeUserInfo(infoSource, {
          phone: fallbackPhone,
          nickName: fallbackNickname,
        });
        if (Array.isArray(payload.roles)) {
          info.roles = payload.roles;
        } else if (payload.roles) {
          info.roles = payload.roles;
        }
        const token =
          payload.token?.accessToken ||
          payload.token?.token ||
          payload.token;
        if (token) {
          store.commit("$uStore", { name: "ithingsToken", value: token });
        }
        if (payload.token) {
          info.token = payload.token;
        }
        return saveUserInfo(info);
      } catch (error) {
        if (fallbackPhone) {
          const fallback = normalizeUserInfo(existing || {}, {
            phone: fallbackPhone,
            nickName: fallbackNickname,
          });
          if (Array.isArray(existing?.roles)) {
            fallback.roles = existing.roles;
          }
          return saveUserInfo(fallback);
        }
        return existing;
      }
    })().finally(() => {
      pendingRequest = null;
    });
  }

  try {
    return await pendingRequest;
  } catch (error) {
    return existing;
  }
}

/**
 * Ensure ithingsProjectId exists in store by fetching user's projects
 * 1) If ithingsProjectId already exists (truthy), do nothing
 * 2) Otherwise, call project info index with empty body and match projectName by current username
 * 3) Optionally cache raw projects list as a map under "projects" for downstream use
 */
export async function ensureProjectId(
  options: EnsureProjectOptions = {}
): Promise<string | null> {
  const { force = false } = options;
  const currentProjectId = store.state["ithingsProjectId"];
  if (!force && typeof currentProjectId === "string" && currentProjectId.trim()) {
    return String(currentProjectId);
  }

  const userInfo = store.state["userInfo"] || {};
  const currentName = firstNonEmpty(
    userInfo.userName,
    userInfo.username,
    userInfo.account,
    userInfo.nickName,
    userInfo.phone
  );
  if (!currentName) {
    return null;
  }

  try {
    const loadProjects = async (): Promise<AnyRecord[]> => {
      const resp: AnyRecord = await userProjects({});
      const payload = unwrapPayload(resp);
      const list = Array.isArray(payload.list)
        ? payload.list
        : Array.isArray(payload.items)
          ? payload.items
          : Array.isArray(payload)
            ? payload
            : [];

      // Build optional projects map for quick lookup (compatible with老项目)
      try {
        const projectsMap: AnyRecord = {};
        list.forEach((item: AnyRecord) => {
          const pid = String(item.projectID || item.projectId || item.id || "");
          if (pid) projectsMap[pid] = item;
        });
        if (Object.keys(projectsMap).length > 0) {
          store.commit("$uStore", { name: "projects", value: projectsMap });
        }
      } catch (_e) {}
      return list;
    };

    const pickMatchedProjectId = (list: AnyRecord[]): string => {
      const matched = list.find((item: AnyRecord) => {
        const name = String(item?.projectName || "").trim();
        return name && name === currentName;
      });
      return String(matched?.projectID || matched?.projectId || matched?.id || "");
    };

    let list = await loadProjects();
    let matchedProjectId = pickMatchedProjectId(list);
    if (!matchedProjectId) {
      try {
        await createFamily({ projectName: currentName });
      } catch (createError) {
        console.log("[project] create failed", createError);
      }
      list = await loadProjects();
      matchedProjectId = pickMatchedProjectId(list);
    }

    if (matchedProjectId) {
      store.commit("$uStore", { name: "ithingsProjectId", value: matchedProjectId });
      return matchedProjectId;
    }
  } catch (_err) {
    // ignore
  }
  return null;
}
