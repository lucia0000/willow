import Dexie, { type EntityTable, type Table } from 'dexie'
import type { Item } from './domain/items'
import type { Area } from './domain/items'

export interface Settings {
  id: 'main'
  name: string
  /** Planned sleep, minutes after midnight. */
  bed: number
  wake: number
  /** How many minutes of plans make a full day. */
  capacity: number
  city: { name: string; lat: number; lon: number } | null
  /** Words shown in "Take with you" on days with that kind of plan. */
  take: Partial<Record<Area, string>>
  news: { app: 'gmail' | 'mail'; from: string } | null
  hidden: ('week' | 'garden' | 'shelf')[]
}
export const DEFAULTS: Settings = { id: 'main', name: '', bed: 1410, wake: 435, capacity: 480, city: null, take: {}, news: null, hidden: [] }
export interface PasscodeRecord { salt: string; hash: string; iterations: number }
/** Facts about this device only. Never part of a backup or of syncing. */
export type DeviceRow =
  | { key: 'passcode'; value: PasscodeRecord }
  | { key: 'attempts'; value: { count: number; waitUntil: number } }
  | { key: 'lastBackupAt'; value: number }

export const SCHEMA_VERSION = 1
export class WillowDb extends Dexie {
  items!: EntityTable<Item, 'id'>
  settings!: EntityTable<Settings, 'id'>
  device!: Table<DeviceRow, string>
  constructor(name = 'willow') {
    super(name)
    // Never edit a published version. Add .version(2).stores(...).upgrade(...) below it instead.
    this.version(1).stores({ items: 'id, day, kind, updatedAt', settings: 'id', device: 'key' })
  }
}
export const db = new WillowDb()
