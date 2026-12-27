"use client";

import { LogoMark } from "./icons";

export function BootScreen() {
  return (
    <div className="boot-screen" data-testid="boot-screen">
      <div className="boot-logo">
        <LogoMark size={52} />
      </div>
      <h1>MedTok</h1>
      <p>正在准备本地学习库…</p>
      <div className="spinner" aria-hidden="true" />
    </div>
  );
}
