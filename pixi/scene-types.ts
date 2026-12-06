import type { Application, Container } from 'pixi.js';

export type StageMode = 'preview' | 'preview-hd' | 'renderer';

export type SceneTransitionType = 'crossfade' | 'cut' | 'fade-black';

export interface SceneTransitionOptions {
	type?: SceneTransitionType;
	durationMs?: number;
}

export interface SceneContext {
	app: Application;
	root: Container;
	mode: StageMode;
	designWidth: number;
	designHeight: number;
	resourceBaseUrl: string;
}

export interface SceneDesignSize {
	width: number;
	height: number;
}

export interface SceneSfxControl {
	id: string;
	label: string;
}

export interface SceneLookAddon {
	id: string;
	intensity: number;
	/** A Pixi-compatible 4 × 5 color matrix. */
	matrix: readonly number[];
}

export interface IScene {
	mount(ctx: SceneContext): Promise<void> | void;
	play(): void;
	pause(): void;
	seek(t: number): void;
	getProgress(): number;
	getDuration?(): number;
	getSfxControls?(): SceneSfxControl[];
	triggerSfx?(id: string): void;
	playSpatialSfx?(): void;
	playShortSfx?(): void;
	stopSfx?(): void;
	resize(w: number, h: number): void;
	destroy(): void;
	getDesignSize?(): SceneDesignSize;
	getStoryLookIntensity?(): number;
	getLookAddons?(): readonly SceneLookAddon[];
}
