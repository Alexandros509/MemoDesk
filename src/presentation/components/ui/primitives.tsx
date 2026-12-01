import * as AlertDialogPrimitive from '@radix-ui/react-alert-dialog';
import * as PopoverPrimitive from '@radix-ui/react-popover';
import * as SliderPrimitive from '@radix-ui/react-slider';
import { cva, type VariantProps } from 'class-variance-authority';
import { clsx, type ClassValue } from 'clsx';
import * as React from 'react';
import { createPortal } from 'react-dom';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

const buttonVariants = cva(
  'inline-flex shrink-0 items-center justify-center gap-1.5 rounded-md text-xs font-medium whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] disabled:pointer-events-none disabled:opacity-50 cursor-pointer',
  {
    variants: {
      variant: {
        ghost: 'text-[var(--fg-muted)] hover:bg-[var(--bg-muted)] hover:text-[var(--fg)]',
        outline:
          'border border-[var(--border)] bg-[var(--bg-surface)] text-[var(--fg)] shadow-2xs hover:bg-[var(--bg-muted)]',
        primary:
          'bg-[var(--primary)] text-[var(--primary-fg)] font-semibold hover:opacity-90',
        danger:
          'bg-[var(--danger)] text-white font-semibold hover:opacity-90',
        dangerGhost:
          'text-[var(--fg-muted)] hover:bg-[var(--danger-soft)] hover:text-[var(--danger)]',
        active:
          'border border-[var(--border)] bg-[var(--bg-muted)] text-[var(--fg)] font-semibold',
      },
      size: {
        sm: 'h-7 px-2.5',
        md: 'h-8 px-3',
        icon: 'h-7 w-7 p-0',
        xsIcon: 'h-6 w-6 p-0',
      },
    },
    defaultVariants: {
      variant: 'ghost',
      size: 'sm',
    },
  },
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  (
    {
      className,
      variant,
      size,
      type = 'button',
      title,
      onMouseEnter,
      onMouseLeave,
      onFocus,
      onBlur,
      onClick,
      onPointerDown,
      onKeyDown,
      ...props
    },
    ref,
  ) => {
    const [tip, setTip] = React.useState<{ x: number; y: number; above: boolean } | null>(null);
    const touchRecentRef = React.useRef(false);
    const id = React.useId();

    const show = (el: HTMLButtonElement) => {
      if (!title || touchRecentRef.current) return;
      const rect = el.getBoundingClientRect();
      const above = rect.bottom + 54 > window.innerHeight && rect.top > 54;
      setTip({
        x: Math.max(8, Math.min(rect.left, window.innerWidth - 250)),
        y: above ? Math.max(8, rect.top - 6) : rect.bottom + 6,
        above,
      });
    };

    React.useEffect(() => {
      if (!tip) return;
      const hide = () => setTip(null);
      const onEsc = (e: KeyboardEvent) => {
        if (e.key === 'Escape') setTip(null);
      };
      window.addEventListener('scroll', hide, true);
      window.addEventListener('keydown', onEsc, true);
      return () => {
        window.removeEventListener('scroll', hide, true);
        window.removeEventListener('keydown', onEsc, true);
      };
    }, [tip]);

    const isIconOnly = size === 'icon' || size === 'xsIcon';
    return (
      <>
        <button
          ref={ref}
          type={type}
          className={cn(buttonVariants({ variant, size }), className)}
          aria-label={props['aria-label'] ?? (isIconOnly ? title : undefined)}
          aria-describedby={tip ? id : props['aria-describedby']}
          onPointerDown={(e) => {
            if (e.pointerType === 'touch') {
              touchRecentRef.current = true;
              window.setTimeout(() => {
                touchRecentRef.current = false;
              }, 600);
            }
            setTip(null);
            onPointerDown?.(e);
          }}
          onMouseEnter={(e) => {
            show(e.currentTarget);
            onMouseEnter?.(e);
          }}
          onMouseLeave={(e) => {
            setTip(null);
            onMouseLeave?.(e);
          }}
          onFocus={(e) => {
            show(e.currentTarget);
            onFocus?.(e);
          }}
          onBlur={(e) => {
            setTip(null);
            onBlur?.(e);
          }}
          onClick={(e) => {
            setTip(null);
            onClick?.(e);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape' || e.key === 'Enter' || e.key === ' ') setTip(null);
            onKeyDown?.(e);
          }}
          {...props}
        />
        {tip &&
          title &&
          createPortal(
            <span
              id={id}
              role="tooltip"
              className="app-tooltip"
              style={{
                left: tip.x,
                top: tip.y,
                transform: tip.above ? 'translateY(-100%)' : undefined,
              }}
            >
              {title}
            </span>,
            document.body,
          )}
      </>
    );
  },
);
Button.displayName = 'Button';

export const Popover = PopoverPrimitive.Root;
export const PopoverTrigger = PopoverPrimitive.Trigger;
export const PopoverAnchor = PopoverPrimitive.Anchor;

export const PopoverContent = React.forwardRef<
  React.ComponentRef<typeof PopoverPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof PopoverPrimitive.Content>
>(({ className, align = 'end', sideOffset = 6, ...props }, ref) => (
  <PopoverPrimitive.Portal>
    <PopoverPrimitive.Content
      ref={ref}
      align={align}
      sideOffset={sideOffset}
      className={cn(
        'z-50 w-68 rounded-lg border border-[var(--border)] bg-[var(--bg-surface)] p-3.5 text-xs text-[var(--fg)] shadow-[var(--shadow-pop)] outline-none',
        className,
      )}
      {...props}
    />
  </PopoverPrimitive.Portal>
));
PopoverContent.displayName = 'PopoverContent';

export const AlertDialog = AlertDialogPrimitive.Root;
export const AlertDialogTrigger = AlertDialogPrimitive.Trigger;

export const AlertDialogContent = React.forwardRef<
  React.ComponentRef<typeof AlertDialogPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof AlertDialogPrimitive.Content>
>(({ className, ...props }, ref) => (
  <AlertDialogPrimitive.Portal>
    <AlertDialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/45 backdrop-blur-[2px]" />
    <AlertDialogPrimitive.Content
      ref={ref}
      className={cn(
        'fixed top-1/2 left-1/2 z-50 w-[calc(100%-2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 rounded-xl border border-[var(--border)] bg-[var(--bg-surface)] p-5 text-[var(--fg)] shadow-2xl outline-none',
        className,
      )}
      {...props}
    />
  </AlertDialogPrimitive.Portal>
));
AlertDialogContent.displayName = 'AlertDialogContent';

export const AlertDialogTitle = React.forwardRef<
  React.ComponentRef<typeof AlertDialogPrimitive.Title>,
  React.ComponentPropsWithoutRef<typeof AlertDialogPrimitive.Title>
>(({ className, ...props }, ref) => (
  <AlertDialogPrimitive.Title
    ref={ref}
    className={cn('text-base font-semibold tracking-tight text-[var(--fg)]', className)}
    {...props}
  />
));
AlertDialogTitle.displayName = 'AlertDialogTitle';

export const AlertDialogDescription = React.forwardRef<
  React.ComponentRef<typeof AlertDialogPrimitive.Description>,
  React.ComponentPropsWithoutRef<typeof AlertDialogPrimitive.Description>
>(({ className, ...props }, ref) => (
  <AlertDialogPrimitive.Description
    ref={ref}
    className={cn('mt-1.5 text-[13px] leading-relaxed text-[var(--fg-muted)]', className)}
    {...props}
  />
));
AlertDialogDescription.displayName = 'AlertDialogDescription';

export const AlertDialogAction = AlertDialogPrimitive.Action;
export const AlertDialogCancel = AlertDialogPrimitive.Cancel;

export const Slider = React.forwardRef<
  React.ComponentRef<typeof SliderPrimitive.Root>,
  React.ComponentPropsWithoutRef<typeof SliderPrimitive.Root>
>(({ className, ...props }, ref) => (
  <SliderPrimitive.Root
    ref={ref}
    className={cn('relative flex w-full touch-none items-center select-none', className)}
    {...props}
  >
    <SliderPrimitive.Track className="relative h-1.5 w-full grow overflow-hidden rounded-full bg-[var(--bg-muted)]">
      <SliderPrimitive.Range className="absolute h-full bg-[var(--primary)]" />
    </SliderPrimitive.Track>
    <SliderPrimitive.Thumb className="block h-3.5 w-3.5 rounded-full border border-[var(--border-strong)] bg-[var(--bg-surface)] shadow-sm transition-transform hover:scale-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]" />
  </SliderPrimitive.Root>
));
Slider.displayName = 'Slider';
