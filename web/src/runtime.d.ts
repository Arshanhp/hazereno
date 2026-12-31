declare namespace React {
  type ReactNode = any;
  type FormEvent = any;
  type ChangeEvent<T = any> = any;
  type MouseEvent<T = any> = any;
  class Component<P = {}, S = {}> {
    constructor(props: P);
    props: P;
    state: S;
    setState<K extends keyof S>(state: Pick<S, K> | S | ((prevState: S, props: P) => Pick<S, K> | S), callback?: () => void): void;
    forceUpdate(callback?: () => void): void;
  }
  const Fragment: any;
  function createElement(type: any, props?: any, ...children: any[]): any;
}
declare const ReactDOM: { render(node: any, container: Element | DocumentFragment): void };
declare namespace JSX {
  interface Element {}
  interface ElementClass { render: any; }
  interface ElementAttributesProperty { props: {}; }
  interface ElementChildrenAttribute { children: {}; }
  interface IntrinsicAttributes { key?: string | number; }
  interface IntrinsicElements { [elemName: string]: any; }
}
interface Window {
  Telegram?: { WebApp?: { initData?: string; initDataUnsafe?: { user?: { id: number; first_name?: string; last_name?: string; username?: string; photo_url?: string } }; ready?: () => void; expand?: () => void; close?: () => void; colorScheme?: string } };
  FaceEngine?: { extract: (input: any, human: any) => Promise<any>; init?: () => Promise<any>; modelName: string; dimensions: number; };
  Human?: any;
  Hands?: any;
}
