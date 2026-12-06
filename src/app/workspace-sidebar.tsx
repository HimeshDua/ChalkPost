import { useState } from 'react'
import { Collapsible } from '@base-ui/react/collapsible'
import { Menu } from '@base-ui/react/menu'
import { ChartLineUpIcon } from '@phosphor-icons/react/dist/csr/ChartLineUp'
import { CaretUpDownIcon } from '@phosphor-icons/react/dist/csr/CaretUpDown'
import { UserCircleIcon } from '@phosphor-icons/react/dist/csr/UserCircle'
import { HugeiconsIcon } from '@hugeicons/react'
import AnalyticsUpIcon from '@hugeicons/core-free-icons/AnalyticsUpIcon'
import { TestPaper, FileValidation, Students, Bookshelf, Users, BookOpen, Settings, Moon, LogOut } from '../components/icons'
import { DisclosureCaret } from '../components/disclosure-caret'
import { ClassAvatar } from '../components/class-avatar'
import { Mascot } from '../components/mascots'
import type { Class } from '../domain/classroom'
import { useTheme } from './theme-toggle'
import {
  Sidebar, SidebarContent, SidebarFooter, SidebarGroup,
  SidebarHeader, SidebarMenu, SidebarMenuAction, SidebarMenuButton, SidebarMenuItem,
  SidebarMenuSub, SidebarMenuSubButton, SidebarMenuSubItem, SidebarMenuSkeleton, SidebarRail, useSidebar,
} from '../components/ui/sidebar'

function ProgressIcon({ size }: { size: number }) {
  return <HugeiconsIcon icon={AnalyticsUpIcon} size={size} strokeWidth={1.8} aria-hidden="true" />
}

export function WorkspaceSidebar({ home, route, teacher, hasAccess, loading, classes, name, role, email, avatar, signOut }: {
  home: string
  route: string
  teacher: boolean
  hasAccess: boolean
  loading: boolean
  classes: Class[]
  name: string
  role: string
  email: string
  avatar: Parameters<typeof Mascot>[0]['variant']
  signOut: () => Promise<void>
}) {
  const { setOpenMobile, isMobile } = useSidebar()
  const { dark, changeTheme } = useTheme()
  const [signingOut, setSigningOut] = useState(false)
  const [signOutError, setSignOutError] = useState('')
  const nav = teacher
    ? [
        { href: '/tests', label: 'Tests', icon: isMobile ? FileValidation : TestPaper },
        { href: '/classes', label: 'Classes', icon: isMobile ? Students : Users },
        { href: '/library', label: 'Subject library', icon: isMobile ? Bookshelf : BookOpen },
        { href: '/providers', label: 'AI settings', icon: Settings },
      ]
    : [
        { href: '/my-tests', label: 'My tests', icon: isMobile ? FileValidation : TestPaper },
        { href: '/my-progress', label: 'My progress', icon: isMobile ? ProgressIcon : ChartLineUpIcon },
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

  const identity = <>
    <Mascot variant={avatar} size={32} />
    <div className="sidebar-identity">
      <span className="truncate font-semibold" title={name}>{name}</span>
      <span className="truncate text-xs text-muted-foreground" title={email}>{email}</span>
    </div>
  </>

  return (
    <Sidebar collapsible="icon" mobileSide="bottom" className="chalkpost-sidebar">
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
          {isMobile && (
            <SidebarGroup role="group" aria-label="Account" className="drawer-account-actions">
              <SidebarMenu>
                <SidebarMenuItem>
                  <SidebarMenuButton isActive={route === '/profile'} render={<a href="#/profile" aria-current={route === '/profile' ? 'page' : undefined} />}>
                    <UserCircleIcon aria-hidden />Profile
                  </SidebarMenuButton>
                </SidebarMenuItem>
                <SidebarMenuItem>
                  <SidebarMenuButton type="button" role="switch" aria-checked={dark} onClick={() => changeTheme(!dark)}>
                    <Moon aria-hidden />Dark mode
                    <span className="sidebar-theme-switch" aria-hidden />
                  </SidebarMenuButton>
                </SidebarMenuItem>
                <SidebarMenuItem>
                  <SidebarMenuButton type="button" data-action="sign-out" disabled={signingOut} onClick={handleSignOut}>
                    <LogOut aria-hidden />{signingOut ? 'Signing out…' : 'Sign out'}
                  </SidebarMenuButton>
                </SidebarMenuItem>
              </SidebarMenu>
            </SidebarGroup>
          )}
          <SidebarGroup>
            <SidebarMenu>
              {loading && [0, 1, 2].map(i => <SidebarMenuItem key={i}><SidebarMenuSkeleton showIcon /></SidebarMenuItem>)}
              {hasAccess && nav.map(({ href, label, icon: Icon }) => {
                const active = route === href || route.startsWith(href + '/') || (href === '/classes' && route.startsWith('/students/'))
                const link = (
                  <SidebarMenuButton tooltip={label} isActive={active} render={<a href={'#' + href} aria-label={label} aria-current={route === href ? 'page' : undefined} />}>
                    <Icon size={20} aria-hidden="true" />
                    <span>{label}</span>
                  </SidebarMenuButton>
                )
                return href === '/classes' && classes.length > 0 ? (
                  <Collapsible.Root key={href} defaultOpen={!isMobile} render={<SidebarMenuItem />}>
                    {link}
                    <Collapsible.Trigger render={<SidebarMenuAction className="classes-toggle" aria-label="Show or hide class rosters" />}>
                      <DisclosureCaret branch />
                    </Collapsible.Trigger>
                    <Collapsible.Panel className="disclosure-panel">
                      <SidebarMenuSub>
                        {classes.map(group => {
                          const href = '/classes/' + group.id
                          return <SidebarMenuSubItem key={group.id}>
                            <SidebarMenuSubButton isActive={route === href} render={<a href={'#' + href} aria-current={route === href ? 'page' : undefined} title={group.name} />}>
                              <ClassAvatar classId={group.id} avatarKey={group.avatar_key} />
                              <span className="roster-name">{group.name}</span>
                            </SidebarMenuSubButton>
                          </SidebarMenuSubItem>
                        })}
                      </SidebarMenuSub>
                    </Collapsible.Panel>
                  </Collapsible.Root>
                ) : <SidebarMenuItem key={href}>{link}</SidebarMenuItem>
              })}
            </SidebarMenu>
          </SidebarGroup>
        </SidebarContent>
        <SidebarFooter>
          {signOutError && <p className="sidebar-account-error" role="alert">{signOutError}</p>}
          {isMobile ? <div className="flex min-w-0 items-center gap-2 px-2 py-1">{identity}</div> : <SidebarMenu>
            <SidebarMenuItem>
              <Menu.Root>
                <Menu.Trigger render={<SidebarMenuButton size="lg" tooltip="Account" className="sidebar-account" aria-label={'Account, ' + name} />}>
                  {identity}
                  <CaretUpDownIcon className="sidebar-account-chevron ml-auto" aria-hidden="true" />
                </Menu.Trigger>
                <Menu.Portal>
                  <Menu.Positioner side="right" align="end" sideOffset={8} className="z-50">
                    <Menu.Popup className="sidebar-account-menu">
                      <div className="sidebar-account-summary"><strong>{name}</strong><span>{email}</span></div>
                      <Menu.Separator className="sidebar-account-separator" />
                      <Menu.Item className="sidebar-account-item" render={<a href="#/profile" />} onClick={() => setOpenMobile(false)}><UserCircleIcon aria-hidden="true" />Profile</Menu.Item>
                      <Menu.CheckboxItem className="sidebar-account-item" checked={dark} onCheckedChange={changeTheme} closeOnClick={false}>
                        <Moon />
                        Dark mode
                        <span className="sidebar-theme-switch" aria-hidden="true" />
                      </Menu.CheckboxItem>
                      <Menu.Separator className="sidebar-account-separator" />
                      <Menu.Item className="sidebar-account-item" disabled={signingOut} onClick={handleSignOut}><LogOut />{signingOut ? 'Signing out…' : 'Sign out'}</Menu.Item>
                    </Menu.Popup>
                  </Menu.Positioner>
                </Menu.Portal>
              </Menu.Root>
            </SidebarMenuItem>
          </SidebarMenu>}
        </SidebarFooter>
      </div>
      <SidebarRail />
    </Sidebar>
  )
}

