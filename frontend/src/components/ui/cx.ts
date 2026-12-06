/** Junta classes CSS, ignorando as falsas. */
const cx = (...classes: Array<string | false | null | undefined>) => classes.filter(Boolean).join(' ')

export { cx }
