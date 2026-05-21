declare global {
  interface Window {
    __RUNTIME__?: {
      amapJsKey?: string;
      amapSecurityJsCode?: string;
      wsBaseUrl?: string;
    };
    __SESSION__?: {
      token?: string;
      memberId?: string;
      name?: string;
    };
  }
}

export {};
