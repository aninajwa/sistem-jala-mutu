/** Explicit link categories take precedence over exact legacy slots. */
export function documentCategoriesForKey(key:string, assigned:string[], packageId:string, legacyIds:string[], categories:string[], hasLink:boolean):string[] {
 if(hasLink || assigned.length) return assigned;
 const index=legacyIds.findIndex(id=>key===`${packageId}:${id}`||key.startsWith(`${packageId}:${id}:additional:`));
 return index>=0 && categories[index] ? [categories[index]] : [];
}
