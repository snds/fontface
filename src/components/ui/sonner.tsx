import { Toaster as Sonner, type ToasterProps } from "sonner"
import { Icon } from "@unicron/ui/icon"
import { Spinner } from "@unicron/ui/spinner"

// Light or dark comes from the app (the Appearance setting), passed as `theme`.
const Toaster = ({ ...props }: ToasterProps) => {
  return (
    <Sonner
      theme="system"
      className="toaster group"
      icons={{
        success: <Icon name="checkmark--outline" size={16} />,
        info: <Icon name="information" size={16} />,
        warning: <Icon name="warning--alt" size={16} />,
        error: <Icon name="warning" size={16} />,
        loading: <Spinner aria-hidden className="size-4" />,
      }}
      style={
        {
          "--normal-bg": "var(--popover)",
          "--normal-text": "var(--popover-foreground)",
          "--normal-border": "var(--border)",
          "--border-radius": "var(--radius)",
        } as React.CSSProperties
      }
      toastOptions={{
        classNames: {
          toast: "cn-toast",
        },
      }}
      {...props}
    />
  )
}

export { Toaster }
