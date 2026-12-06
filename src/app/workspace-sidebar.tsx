import { useState } from 'react'
import { Collapsible } from '@base-ui/react/collapsible'
import { Menu } from '@base-ui/react/menu'
import { ChartLineUpIcon, CaretUpDownIcon, UserCircleIcon } from '@phosphor-icons/react'
import { FileValidation, Students, Bookshelf, Sparkles, ChevronRight, LogOut } from '../components/icons'
import { Mascot } from '../components/mascots'
import type { Destination } from './destinations'
import { ThemeToggle } from './theme-toggle'
import {
  Sidebar, SidebarContent, SidebarFooter, SidebarGroup, SidebarGroupLabel,
  SidebarHeader, SidebarMenu, SidebarMenuAction, SidebarMenuButton, SidebarMenuItem,
  SidebarMenuSub, SidebarMenuSubButton, SidebarMenuSubItem, SidebarRail, useSidebar,
} from '../components/ui/sidebar'

export function WorkspaceSidebar({ home, route, teacher, hasAccess, classes, name, role, email, avatar, signOut }: {
  home: string
  route: string
  teacher: boolean
  hasAccess: boolean
  classes: Destination[]
  name: string
  role: string
  email: string
  avatar: Parameters<typeof Mascot>[0]['variant']
  signOut: () => Promise<void>
}) {
  const { setOpenMobile, isMobile } = useSidebar()
  const [signingOut, setSigningOut] = useState(false)
  const [signOutError, setSignOutError] = useState('')
  const nav = teacher
    ? [
        { href: '/tests', label: 'Tests', icon: FileValidation },
        { href: '/classes', label: 'Classes', icon: Students },
        { href: '/library', label: 'Subject library', icon: Bookshelf },
        { href: '/providers', label: 'AI settings', icon: Sparkles },
      ]
    : [
        { href: '/my-tests', label: 'My tests', icon: FileValidation },
        { href: '/my-progress', label: 'My progress', icon: ChartLineUpIcon },
      ]

  async function handleSignOut() {
    setSigningOut(true)
    setSignOutError('')
    try {
      await signOut()
    } catch {
      setSignOutError('Could not sign out. Please try again.')
    } finally {
      setSigningOut(false)
    }
  }

  return (
    <Sidebar collapsible="icon" className="chalkpost-sidebar">
      <div className="flex min-h-0 flex-1 flex-col" onClick={(event) => {
        if (event.target instanceof Element && event.target.closest('a')) setOpenMobile(false)
      }}>
        <SidebarHeader>
          <SidebarMenu>
            <SidebarMenuItem>
              <SidebarMenuButton size="lg" tooltip="ChalkPost home" className="sidebar-brand" render={<a href={'#' + home} aria-label="ChalkPost home" />}>
                <img className="sidebar-brand-icon" src="/dot/icon-96.png" alt="" />
                <div className="sidebar-identity">
                  <span className="font-semibold">ChalkPost</span>
                  <span className="text-xs text-muted-foreground">{role} workspace</span>
                </div>
              </SidebarMenuButton>
            </SidebarMenuItem>
          </SidebarMenu>
        </SidebarHeader>
        <SidebarContent role="navigation" aria-label="Workspace">
          <SidebarGroup>
            <SidebarGroupLabel>Workspace</SidebarGroupLabel>
            <SidebarMenu>
              {hasAccess && nav.map(({ href, label, icon: Icon }) => {
                const active = route === href || route.startsWith(href + '/') || (href === '/classes' && route.startsWith('/students/'))
                const link = (
                  <SidebarMenuButton tooltip={label} isActive={active} render={<a href={'#' + href} aria-label={label} aria-current={route === href ? 'page' : undefined} />}>
                    <Icon size={20} />
                    <span>{label}</span>
                  </SidebarMenuButton>
                )
                return href === '/classes' && classes.length > 0 ? (
                  <Collapsible.Root key={href} defaultOpen render={<SidebarMenuItem />}>
                    {link}
                    <Collapsible.Trigger render={<SidebarMenuAction className="classes-toggle" aria-label="Show or hide class rosters" />}>
                      <ChevronRight />
                    </Collapsible.Trigger>
                    <Collapsible.Panel>
                      <SidebarMenuSub>
                        {classes.map((item) => (
                          <SidebarMenuSubItem key={item.href}>
                            <SidebarMenuSubButton isActive={route === item.href} render={<a href={'#' + item.href} aria-current={route === item.href ? 'page' : undefined} title={item.label} />}>
                              <span className="roster-name">{item.label}</span>
                            </SidebarMenuSubButton>
                          </SidebarMenuSubItem>
                        ))}
                      </SidebarMenuSub>
                    </Collapsible.Panel>
                  </Collapsible.Root>
                ) : <SidebarMenuItem key={href}>{link}</SidebarMenuItem>
              })}
            </SidebarMenu>
          </SidebarGroup>
        </SidebarContent>
        <SidebarFooter>
          <SidebarMenu><SidebarMenuItem><ThemeToggle /></SidebarMenuItem></SidebarMenu>
          {signOutError && <p className="sidebar-account-error" role="alert">{signOutError}</p>}
          <SidebarMenu>
            <SidebarMenuItem>
              <Menu.Root>
                <Menu.Trigger render={<SidebarMenuButton size="lg" tooltip="Account" className="sidebar-account" aria-label={'Account, ' + name} />}>
                  <Mascot variant={avatar} size={32} />
                  <div className="sidebar-identity"><span className="truncate font-semibold" title={name}>{name}</span><span className="truncate text-xs text-muted-foreground" title={email}>{email}</span></div>
                  <CaretUpDownIcon className="sidebar-account-chevron ml-auto" aria-hidden="true" />
                </Menu.Trigger>
                <Menu.Portal>
                  <Menu.Positioner side={isMobile ? 'top' : 'right'} align="end" sideOffset={8} className="z-50">
                    <Menu.Popup className="sidebar-account-menu">
                      <div className="sidebar-account-summary"><strong>{name}</strong><span>{email}</span></div>
                      <Menu.Separator className="sidebar-account-separator" />
                      <Menu.Item className="sidebar-account-item" render={<a href="#/profile" />} onClick={() => setOpenMobile(false)}><UserCircleIcon aria-hidden="true" />Profile</Menu.Item>
                      <Menu.Item className="sidebar-account-item" disabled={signingOut} onClick={handleSignOut}><LogOut />{signingOut ? 'Signing out…' : 'Sign out'}</Menu.Item>
                    </Menu.Popup>
                  </Menu.Positioner>
                </Menu.Portal>
              </Menu.Root>
            </SidebarMenuItem>
          </SidebarMenu>
        </SidebarFooter>
      </div>
      <SidebarRail />
    </Sidebar>
  )
}

