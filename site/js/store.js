import { DEFAULT_CATEGORIES } from './defaults.js';

const PREFIX = 'site-pregoes:';

function read(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem(PREFIX + key)) ?? fallback;
  } catch {
    return fallback;
  }
}

function write(key, value) {
  try {
    localStorage.setItem(PREFIX + key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

const isText = (value) => typeof value === 'string' && value.trim() !== '';
const cleanList = (list) => [...new Set((Array.isArray(list) ? list : []).filter(isText).map((text) => text.trim()))];

export function parseCategories(value) {
  if (!Array.isArray(value)) return null;
  const categories = value
    .filter((category) => isText(category?.name))
    .map(({ name, include, exclude }) => ({ name: name.trim(), include: cleanList(include), exclude: cleanList(exclude) }));
  return categories.length ? categories : null;
}

export const defaultCategories = () => structuredClone(DEFAULT_CATEGORIES);
export const loadCategories = () => parseCategories(read('categories')) ?? defaultCategories();
export const saveCategories = (categories) => write('categories', categories);

export const loadMarks = () => new Map(Object.entries(read('marks', {})));
export const saveMarks = (marks) => write('marks', Object.fromEntries(marks));
