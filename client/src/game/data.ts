/** Числа игры из data/*.json, которые нужны клиенту для подсказок и мгновенного отклика. Решает всё равно сервер. */
import balance from '@data/balance.json';
import builds from '@data/builds.json';
import items from '@data/items.json';
import monsters from '@data/monsters.json';
import objects from '@data/objects.json';
import props from '@data/props.json';
import recipes from '@data/recipes.json';

export interface ObjectDef { gives?: string; n?: number; hp: number; tool?: string; act: 'chop' | 'pry' | 'pick'; loot?: Record<string, [number, number]>; blocks?: boolean }
export interface ItemDef { stack: number; kind: string; slot?: string; damage?: number; reach?: number; chop?: number; pry?: number; light?: number; cone?: number; fire?: number; food?: number; hp?: number; rate?: number; ammo?: string }
export interface BuildDef { fixed?: boolean; on?: 'window' | 'mount' | 'ground'; hp?: number; r?: number; long?: number; solid?: boolean; light?: number; cone?: number; seats?: number; slots?: number }
export interface RecipeDef { item?: string; n?: number; build?: string; needs: Record<string, number>; near?: string; time: number }
export interface MonsterDef { hp: number; r: number; damage: number; reach: number; speed: Record<string, number>; windup: number; cooldown: number }

export const HERO = balance.hero;
export const DOWN = balance.down;
export const OBJECTS = objects as unknown as Record<string, ObjectDef>;
export const ITEMS = items as unknown as Record<string, ItemDef>;
export const BUILDS = builds as unknown as Record<string, BuildDef>;
export const RECIPES = recipes as unknown as Record<string, RecipeDef>;
export const MONSTERS = monsters as unknown as Record<string, MonsterDef>;
export const PROPS = props as unknown as Record<string, { chapter: number; /** Огонёк на вещи: точка от её нуля. */ light?: [number, number, number] }>;
/** Последняя глава мирная: очередь, Контролер и хозяйка никому не враги. Нет ни удара, ни тревоги в звуке. */
export const PEACE = 5;
