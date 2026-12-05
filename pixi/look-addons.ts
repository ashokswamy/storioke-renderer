import { ColorMatrixFilter, type ColorMatrix, type Container } from 'pixi.js';
import type { SceneLookAddon } from './scene-types';

export interface ActiveSceneLookAddons {
	destroy(): void;
}

const IDENTITY_MATRIX = [1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0];

function mixMatrix(matrix: readonly number[], intensity: number): ColorMatrix {
	if (matrix.length !== IDENTITY_MATRIX.length) {
		throw new Error(`Color-matrix look addons require 20 values; received ${matrix.length}.`);
	}
	const amount = Math.min(1, Math.max(0, intensity));
	return IDENTITY_MATRIX.map(
		(value, index) => value + (matrix[index] - value) * amount
	) as ColorMatrix;
}

export function applySceneLookAddons(
	target: Container,
	addons: readonly SceneLookAddon[]
): ActiveSceneLookAddons | null {
	const filters = addons
		.filter((addon) => addon.intensity > 0)
		.map((addon) => {
			const filter = new ColorMatrixFilter();
			filter.matrix = mixMatrix(addon.matrix, addon.intensity);
			return filter;
		});

	if (filters.length === 0) return null;
	target.filters = [...(target.filters ?? []), ...filters];

	return {
		destroy(): void {
			target.filters = (target.filters ?? []).filter(
				(filter) => !filters.some((appliedFilter) => appliedFilter === filter)
			);
			for (const filter of filters) filter.destroy();
		}
	};
}
