import { createElement, type ComponentProps } from 'react'
import { HugeiconsIcon } from '@hugeicons/react'
import {
  FileValidationIcon,
  StudentsIcon,
  Bookshelf01Icon,
  SparklesIcon,
  Settings01Icon,
  Sun03Icon,
  Moon02Icon,
  ArrowLeft01Icon,
  ArrowRight01Icon,
  BookOpen01Icon,
  ClipboardListIcon,
  Logout01Icon,
  Add01Icon,
  Delete02Icon,
  UserGroupIcon,
  Search01Icon,
  Link01Icon,
  Cancel01Icon,
  Tick02Icon,
  ArrowDown01Icon,
  SidebarLeftIcon,
  Loading03Icon,
} from '@hugeicons/core-free-icons'

type Props = ComponentProps<typeof HugeiconsIcon>

function iconComponent(icon: Props['icon']) {
  return function Icon(props: Omit<Props, 'icon'>) {
    return createElement(HugeiconsIcon, { 'aria-hidden': true, strokeWidth: 1.8, ...props, icon })
  }
}

export const ArrowLeft = iconComponent(ArrowLeft01Icon)
export const ArrowRight = iconComponent(ArrowRight01Icon)
export const BookOpen = iconComponent(BookOpen01Icon)
export const ChevronRight = iconComponent(ArrowRight01Icon)
export const ClipboardList = iconComponent(ClipboardListIcon)
export const LogOut = iconComponent(Logout01Icon)
export const Plus = iconComponent(Add01Icon)
export const Trash2 = iconComponent(Delete02Icon)
export const Users = iconComponent(UserGroupIcon)
export const Search = iconComponent(Search01Icon)
export const LinkIcon = iconComponent(Link01Icon)
export const Close = iconComponent(Cancel01Icon)
export const Check = iconComponent(Tick02Icon)
export const Down = iconComponent(ArrowDown01Icon)
export const Panel = iconComponent(SidebarLeftIcon)
export const Loading = iconComponent(Loading03Icon)
export const Settings = iconComponent(Settings01Icon)
export const Sun = iconComponent(Sun03Icon)
export const Moon = iconComponent(Moon02Icon)
export const FileValidation = iconComponent(FileValidationIcon)
export const Students = iconComponent(StudentsIcon)
export const Bookshelf = iconComponent(Bookshelf01Icon)
export const Sparkles = iconComponent(SparklesIcon)
