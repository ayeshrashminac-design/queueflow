import type { ComponentProps } from 'react'
import { Slot } from '@radix-ui/react-slot'
import { cva, type VariantProps } from 'class-variance-authority'

// Adapted from the shadcn/ui Button. See LICENSES/shadcn-ui.txt.
const buttonVariants = cva('button', {
  variants: {
    variant: {
      primary: 'primary',
      secondary: 'secondary',
      subtle: 'subtle',
      danger: 'danger',
      white: 'white',
    },
  },
  defaultVariants: { variant: 'primary' },
})

export function Button({ asChild = false, className, variant, type = 'button', ...props }:
  ComponentProps<'button'> & VariantProps<typeof buttonVariants> & { asChild?: boolean }) {
  const Component = asChild ? Slot : 'button'
  return <Component data-slot="button" type={asChild ? undefined : type}
    className={buttonVariants({ variant, className })} {...props} />
}

