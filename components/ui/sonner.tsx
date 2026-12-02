"use client"

import { Toaster as Sonner, type ToasterProps } from "sonner"

const Toaster = ({ ...props }: ToasterProps) => {
  return (
    <Sonner
      theme="dark"
      position="top-center"
      className="toaster group"
      style={
        {
          "--normal-bg": "var(--glass-raised)",
          "--normal-text": "var(--popover-foreground)",
          "--normal-border": "var(--glass-edge)",
          "--border-radius": "var(--radius-inner)",
        } as React.CSSProperties
      }
      toastOptions={{ classNames: { toast: "font-sans text-[15px]" } }}
      {...props}
    />
  )
}

export { Toaster }
