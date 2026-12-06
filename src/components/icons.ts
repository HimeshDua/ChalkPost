import { createElement, type ComponentProps } from 'react'
import { HugeiconsIcon } from '@hugeicons/react'
import FileEditIcon from '@hugeicons/core-free-icons/FileEditIcon'
import FileValidationIcon from '@hugeicons/core-free-icons/FileValidationIcon'
import StudentsIcon from '@hugeicons/core-free-icons/StudentsIcon'
import Bookshelf01Icon from '@hugeicons/core-free-icons/Bookshelf01Icon'
import SparklesIcon from '@hugeicons/core-free-icons/SparklesIcon'
import Settings01Icon from '@hugeicons/core-free-icons/Settings01Icon'
import Sun03Icon from '@hugeicons/core-free-icons/Sun03Icon'
import Moon02Icon from '@hugeicons/core-free-icons/Moon02Icon'
import ArrowLeft01Icon from '@hugeicons/core-free-icons/ArrowLeft01Icon'
import ArrowRight01Icon from '@hugeicons/core-free-icons/ArrowRight01Icon'
import BookOpen01Icon from '@hugeicons/core-free-icons/BookOpen01Icon'
import ClipboardListIcon from '@hugeicons/core-free-icons/ClipboardListIcon'
import Logout01Icon from '@hugeicons/core-free-icons/Logout01Icon'
import Add01Icon from '@hugeicons/core-free-icons/Add01Icon'
import Delete02Icon from '@hugeicons/core-free-icons/Delete02Icon'
import UserGroupIcon from '@hugeicons/core-free-icons/UserGroupIcon'
import Search01Icon from '@hugeicons/core-free-icons/Search01Icon'
import Link01Icon from '@hugeicons/core-free-icons/Link01Icon'
import Cancel01Icon from '@hugeicons/core-free-icons/Cancel01Icon'
import Tick02Icon from '@hugeicons/core-free-icons/Tick02Icon'
import ArrowDown01Icon from '@hugeicons/core-free-icons/ArrowDown01Icon'
import SidebarLeftIcon from '@hugeicons/core-free-icons/SidebarLeftIcon'
import Loading03Icon from '@hugeicons/core-free-icons/Loading03Icon'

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
export const TestPaper = iconComponent(FileEditIcon)
export const FileValidation = iconComponent(FileValidationIcon)
export const Students = iconComponent(StudentsIcon)
export const Bookshelf = iconComponent(Bookshelf01Icon)
export const Sparkles = iconComponent(SparklesIcon)
