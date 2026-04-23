import Vue from 'vue'
declare module "vue/types/vue" {
  interface Vue {
    $message: string;
    $api:any;
  }
}