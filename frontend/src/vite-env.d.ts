/// <reference types="vite/client" />

declare module "igv" {
  const igv: {
    createBrowser: (container: HTMLElement, options: Record<string, any>) => Promise<any>;
  };
  export default igv;
}
