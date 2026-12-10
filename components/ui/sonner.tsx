"use client"

import { useTheme } from "next-themes"
import { Toaster as Sonner, type ToasterProps } from "sonner"
import { CircleAlert, CircleCheck, Info, Loader2, TriangleAlert } from "lucide-react"

const Toaster = ({ ...props }: ToasterProps) => {
  const { theme = "system" } = useTheme()

  return (
    <Sonner
      theme={theme as ToasterProps["theme"]}
      position="bottom-center"
      duration={5000}
      visibleToasts={3}
      gap={8}
      offset={24}
      mobileOffset={16}
      className="toaster group"
      icons={{
        success: <CircleCheck className="size-5 text-primary" strokeWidth={1.5} />,
        info: <Info className="size-5 text-muted-foreground" strokeWidth={1.5} />,
        warning: <TriangleAlert className="size-5 text-muted-foreground" strokeWidth={1.5} />,
        error: <CircleAlert className="size-5 text-destructive" strokeWidth={1.5} />,
        loading: <Loader2 className="size-5 animate-spin text-muted-foreground" strokeWidth={1.5} />,
      }}
      style={
        {
          "--normal-bg": "var(--card)",
          "--normal-text": "var(--card-foreground)",
          "--normal-border": "var(--border)",
          "--border-radius": "14px",
          "--width": "380px",
        } as React.CSSProperties
      }
      toastOptions={{
        classNames: {
          toast:
            "!items-center !gap-3 !rounded-[14px] !border !border-border !bg-card !py-3 !pl-4 !pr-3 !font-sans !text-foreground !shadow-[0_8px_24px_rgb(0_0_0/0.12)]",
          content: "!gap-0.5",
          title: "!text-sm !font-medium !leading-5",
          description: "!text-[13px] !leading-5 !text-muted-foreground",
          icon: "!m-0 !flex !size-5 !items-center !justify-center",
          actionButton:
            "!ml-auto !h-8 !rounded-lg !bg-transparent !px-3 !text-sm !font-medium !text-primary transition-colors duration-150 hover:!bg-primary/10",
          cancelButton: "!h-8 !rounded-lg !bg-muted !px-3 !text-sm !text-foreground",
        },
      }}
      {...props}
    />
  )
}

export { Toaster }
