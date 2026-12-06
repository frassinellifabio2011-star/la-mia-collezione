// Accordion di shadcn/ui adattato all'app: stessa struttura Radix, ma con
// classi CSS dell'app (index.css, sezione "Accordion") al posto di Tailwind.
import * as React from 'react'
import { Accordion as AccordionPrimitive } from 'radix-ui'

const cx = (...c: (string | undefined | false)[]) => c.filter(Boolean).join(' ')

function Accordion(props: React.ComponentProps<typeof AccordionPrimitive.Root>) {
  return <AccordionPrimitive.Root data-slot="accordion" {...props} className={cx('acc', props.className)} />
}

function AccordionItem({ className, ...props }: React.ComponentProps<typeof AccordionPrimitive.Item>) {
  return <AccordionPrimitive.Item data-slot="accordion-item" className={cx('acc-item', className)} {...props} />
}

function AccordionTrigger({ className, children, ...props }: React.ComponentProps<typeof AccordionPrimitive.Trigger>) {
  return (
    <AccordionPrimitive.Header className="acc-head">
      <AccordionPrimitive.Trigger data-slot="accordion-trigger" className={cx('acc-trigger', className)} {...props}>
        <span className="acc-label">{children}</span>
        <svg className="acc-chevron" viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
          <path d="M4 6l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </AccordionPrimitive.Trigger>
    </AccordionPrimitive.Header>
  )
}

function AccordionContent({ className, children, ...props }: React.ComponentProps<typeof AccordionPrimitive.Content>) {
  return (
    <AccordionPrimitive.Content data-slot="accordion-content" className="acc-content" {...props}>
      <div className={cx('acc-body', className)}>{children}</div>
    </AccordionPrimitive.Content>
  )
}

export { Accordion, AccordionItem, AccordionTrigger, AccordionContent }
