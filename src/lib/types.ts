export type Role = 'GARDENER' | 'CARETAKER' | 'GUEST';
export type Seed = { id:string; spot:number; flower_type:string; planted_at:string; watered_at:string|null; opened_at:string|null; removed_at?:string|null };
export type Gift = {id:string; kind:string; location:number; created_at:string; claimed_at:string|null; placement_u?:number|null; placement_v?:number|null};
/** A wish made on the shooting star, kept in the memory book for both of them. */
export type Wish = {id:string; wished_by:'GARDENER'|'CARETAKER'; wish:string; made_at:string};
export type Content = {message:string; spotify_url:string|null; photo_path:string|null; caption:string; photoUrl?:string};
export type StoreCategory = 'DECORATION'|'FASHION';
export type Catalog = {id:string; name:string; description:string; price:number; category:StoreCategory; placement_size?:number};
export type Inventory = {id:string; catalog_id:string; purchased_at:string};
export type Decoration = {inventory_id:string; catalog_id:string; slot:number; placement_u?:number|null; placement_v?:number|null; facing?:number};
export type Transaction = {id:string; amount:number; reason:string; created_at:string};
export type FashionCharacter = 'LABIB'|'MEHEZAD';
export type FashionSlot = 'outfit'|'headwear'|'accessory';
export type FashionRarity = 'common'|'uncommon'|'rare'|'epic'|'legendary';
export type FashionOwnershipTarget = FashionCharacter|'BOTH';
export type FashionCatalogItem = Catalog & {slot:FashionSlot; rarity:FashionRarity; ownership_target:FashionOwnershipTarget; matching_set_id:string|null; is_default:boolean; collection?:'classic'|'desi'};
export type FashionVariant = {catalog_id:string; character:FashionCharacter; slot:FashionSlot; sprite_ref:string};
export type FashionOwnership = {id:string; catalog_id:string; purchased_by:string; purchased_at:string};
export type EquippedFashion = {character:FashionCharacter; slot:FashionSlot; catalog_id:string; equipped_at:string};
export type FashionState = {catalog:FashionCatalogItem[]; variants:FashionVariant[]; ownership:FashionOwnership[]; equipped:EquippedFashion[]};
export type PublicFashionState = Pick<FashionState,'variants'|'equipped'>;
export type FashionPurchaseResult = {ownership_id:string; catalog_id:string; purchased:boolean; balance:number};
export type FashionEquipResult = {character:FashionCharacter; slot:FashionSlot; catalog_id:string; sprite_ref:string};
export type BoomboxScene = {dedication_id:string|null;playing:boolean;expires_at:string|null};
/** A shared "Swing together": both of them ride this swing (a decoration's inventory id) from `at`. */
export type SwingTogether = {decoration:string;at:number};
export type GardenState = {swingReady?:boolean;swingTogether?:SwingTogether;wishes?:Wish[];musicPlaying?:boolean;boombox?:boolean;sharedBoombox?:boolean;boomboxScene?:BoomboxScene;seeds:Seed[]; gifts:Gift[]; decorations:Decoration[]; catalog:Catalog[]; inventory:Inventory[]; transactions:Transaction[]; fashion:PublicFashionState; balance:number; role:Role; epoch:number; serverTime:number; angryMode:boolean; rainbowMode:boolean; noDataMode:boolean};
