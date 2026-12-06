import { CaretDownIcon } from '@phosphor-icons/react/dist/csr/CaretDown'
import './disclosure-caret.css'

export function DisclosureCaret({ branch = false, size = 16, className = '' }: {
  branch?: boolean
  size?: number
  className?: string
}) {
  return <CaretDownIcon aria-hidden size={size} data-branch={branch || undefined}
    className={'disclosure-caret ' + className} />
}
