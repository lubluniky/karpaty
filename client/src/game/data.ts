/** Числа игры из data/*.json, которые нужны клиенту для подсказок и мгновенного отклика. Решает всё равно сервер. */
import balance from '@data/balance.json';
import builds from '@data/builds.json';
import items from '@data/items.json';
import monsters from '@data/monsters.json';
import objects from '@data/objects.json';
import props from '@data/props.json';
import recipes from '@data/recipes.json';

export interface ObjectDef { gives: string; n: number; also?: string; alsoN?: number; hp: number; tool?: string; act: 'chop' | 'mine' | 'pick'; regrow: number }
export interface ItemDef { stack: number; kind: string; slot?: string; damage?: number; reach?: number; chop?: number; mine?: number; light?: number; fuel?: number; food?: number; hp?: number; throw?: number }
export interface BuildDef { hp: number; r: number; solid?: boolean; fixed?: boolean; fuel?: number; start?: number; burn?: number; light?: [number, number]; onWater?: boolean }
export interface RecipeDef { item?: string; n?: number; build?: string; needs: Record<string, number>; near?: string; time: number }
export interface MonsterDef { hp: number; r: number; damage: number; reach: number; speed: { sneak: number; walk: number; lunge: number; flee: number }; windup: number; cooldown: number }

export const B = balance;
export const OBJECTS = objects as unknown as Record<string, ObjectDef>;
export const ITEMS = items as unknown as Record<string, ItemDef>;
export const BUILDS = builds as unknown as Record<string, BuildDef>;
export const RECIPES = recipes as unknown as Record<string, RecipeDef>;
export const MONSTERS = monsters as unknown as Record<string, MonsterDef>;
export const PROPS = props as unknown as Record<string, { chapter: number }>;
