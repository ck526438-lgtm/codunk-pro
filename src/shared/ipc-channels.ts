/** Canaux IPC — liste blanche utilisée par le main et le preload. */
export const IPC = {
  app: {
    info: 'app:info',
  },
  notes: {
    list: 'notes:list',
    get: 'notes:get',
    create: 'notes:create',
    update: 'notes:update',
    softDelete: 'notes:softDelete',
    restore: 'notes:restore',
    purge: 'notes:purge',
    purgeTrash: 'notes:purgeTrash',
  },
  tasks: {
    list: 'tasks:list',
    create: 'tasks:create',
    update: 'tasks:update',
    delete: 'tasks:delete',
  },
  settings: {
    getAll: 'settings:getAll',
    set: 'settings:set',
  },
  ai: {
    getConfig: 'ai:getConfig',
    setApiKey: 'ai:setApiKey',
    clearApiKey: 'ai:clearApiKey',
    testConnection: 'ai:testConnection',
    chat: 'ai:chat',
    cancel: 'ai:cancel',
    chunk: 'ai:chunk',
  },
  data: {
    exportJson: 'data:exportJson',
    importJson: 'data:importJson',
    backupDb: 'data:backupDb',
  },
} as const
