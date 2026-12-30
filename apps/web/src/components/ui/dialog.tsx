import { Dialog as Primitive } from "radix-ui";
import { X } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";
import { useReturnFocus } from "@/lib/returnFocus";
import { cn } from "@/lib/utils";

export const Dialog = Primitive.Root;
export const DialogTrigger = Primitive.Trigger;
export const DialogClose = Primitive.Close;

/** Centered modal on the Radix dialog (focus trap, Escape, focus restore). */
export function DialogContent({
  className,
  children,
  title,
  description,
  onOpenAutoFocus,
  onCloseAutoFocus,
  ...props
}: Omit<ComponentProps<typeof Primitive.Content>, "title"> & {
  title: ReactNode;
  description?: ReactNode;
}) {
  const focus = useReturnFocus({ onOpenAutoFocus, onCloseAutoFocus });
  return (
    <Primitive.Portal>
      <Primitive.Overlay className="fixed inset-0 z-40 bg-[#08152a61]" />
      <Primitive.Content
        {...(!description && { "aria-describedby": undefined })}
        className={cn("modal max-w-lg", className)}
        {...props}
        {...focus}
      >
        <div className="modal-header">
          <Primitive.Title className="min-w-0 [overflow-wrap:anywhere]">
            {title}
          </Primitive.Title>
          <Primitive.Close className="grid size-9 shrink-0 place-items-center rounded-sm text-soft hover:bg-accent">
            <X className="size-4" />
            <span className="sr-only">Close</span>
          </Primitive.Close>
        </div>
        <div className="modal-body">
          {description && (
            <Primitive.Description className="text-xs leading-relaxed text-soft">
              {description}
            </Primitive.Description>
          )}
          {children}
        </div>
      </Primitive.Content>
    </Primitive.Portal>
  );
}

export function DialogFooter({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      className={cn("flex flex-wrap justify-end gap-2.5", className)}
      {...props}
    />
  );
}
