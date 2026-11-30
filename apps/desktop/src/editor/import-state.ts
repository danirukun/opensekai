export interface ImportTracker {
 readonly entities: ReadonlySet<string>;
 readonly dialogOpen: boolean;
}

export const EMPTY_IMPORTS: ImportTracker = {
 entities: new Set(),
 dialogOpen: false,
};

export function canStartImport(state: ImportTracker, entityId: string): boolean {
 return !state.dialogOpen && !state.entities.has(entityId);
}

export function beginImport(state: ImportTracker, entityId: string): ImportTracker {
 const entities = new Set(state.entities);
 entities.add(entityId);
 return { entities, dialogOpen: true };
}

export function endImport(state: ImportTracker, entityId: string): ImportTracker {
 const entities = new Set(state.entities);
 entities.delete(entityId);
 return { entities, dialogOpen: entities.size > 0 };
}

export function isEntityImporting(state: ImportTracker, entityId: string): boolean {
 return state.entities.has(entityId);
}
