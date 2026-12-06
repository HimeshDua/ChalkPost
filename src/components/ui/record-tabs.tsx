import type { ComponentProps } from 'react'
import { Tabs } from '@base-ui/react/tabs'
import { Card } from './card'

const styles = {
  roster: 'class-records',
  progress: 'class-records progress-records',
  student: 'class-records student-records',
}

function Root({ variant = 'roster', ...props }: Omit<ComponentProps<typeof Tabs.Root>, 'render' | 'className'> & { variant?: keyof typeof styles }) {
  return <Tabs.Root {...props} className={styles[variant]} render={<Card />} />
}

function List(props: Omit<ComponentProps<typeof Tabs.List>, 'className'>) {
  return <Tabs.List {...props} className="class-record-tabs" />
}

export const RecordTabs = { Root, List, Tab: Tabs.Tab, Panel: Tabs.Panel }
