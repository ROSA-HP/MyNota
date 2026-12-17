import type { ButtonHTMLAttributes, ReactNode } from 'react'
import { cn } from '@/lib/cn'
import { Spinner } from './Spinner'

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger'
type Size = 'sm' | 'md' | 'lg'

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant
  size?: Size
  loading?: boolean
  icon?: ReactNode
  /** Icon after the label (mirrors automatically in RTL when it is directional). */
  iconEnd?: ReactNode
  fullWidth?: boolean
}

const variants: Record<Variant, string> = {
  primary:
    'bg-brand text-brand-ink border-line neo-shadow-brand hover:bg-brand-hover disabled:bg-paper-sunken disabled:text-ink-muted',
  secondary:
    'bg-surface text-ink border-line neo-shadow hover:bg-surface-muted disabled:bg-paper-sunken disabled:text-ink-muted',
  ghost: 'bg-transparent text-ink border-transparent hover:bg-paper-sunken disabled:text-ink-faint',
  danger:
    'bg-danger text-danger-ink border-line neo-shadow hover:brightness-95 disabled:bg-paper-sunken disabled:text-ink-muted',
}

// md/lg meet the 44px touch-target minimum for tablets.
const sizes: Record<Size, string> = {
  sm: 'min-h-9 px-3 text-sm gap-1.5 pointer-coarse:min-h-11',
  md: 'min-h-11 px-4 text-[15px] gap-2',
  lg: 'min-h-13 px-6 text-base gap-2.5',
}

export function buttonClasses({
  variant = 'primary',
  size = 'md',
  fullWidth = false,
  className,
}: Pick<ButtonProps, 'variant' | 'size' | 'fullWidth' | 'className'>): string {
  return cn(
    'neo-btn group/btn inline-flex select-none items-center justify-center rounded-neo border-2 font-semibold',
    // Disabled stays legible: a flat, sunken button instead of a faded one.
    'cursor-pointer disabled:cursor-not-allowed disabled:shadow-none disabled:hover:brightness-100',
    variants[variant],
    sizes[size],
    fullWidth && 'w-full',
    className,
  )
}

export function Button({
  variant,
  size,
  loading = false,
  icon,
  iconEnd,
  fullWidth,
  className,
  children,
  disabled,
  type = 'button',
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      className={buttonClasses({ variant, size, fullWidth, className })}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...rest}
    >
      {loading ? <Spinner size={16} /> : icon}
      {children}
      {!loading && iconEnd && (
        // The trailing icon (usually an arrow) leans forward on hover.
        <span className="inline-flex transition-transform duration-300 ease-spring group-hover/btn:translate-x-0.5 rtl:group-hover/btn:-translate-x-0.5">
          {iconEnd}
        </span>
      )}
    </button>
  )
}
