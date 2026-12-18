// See https://svelte.dev/docs/kit/types#app.d.ts
declare global {
  /** The path KTG Web CMS is served under (KTG_CMS_BASE at build time), "" at the root. */
  const __KTG_BASE__: string;

  namespace App {
    interface Locals {
      locale: "es";
    }
  }
}

export {};
