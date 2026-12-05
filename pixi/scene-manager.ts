import { Container } from 'pixi.js';
import type { Application } from 'pixi.js';
import type { IScene, SceneContext, SceneSfxControl, StageMode } from './scene-types';
import { DESIGN_HEIGHT, DESIGN_WIDTH } from './app';
import { setStageMode } from './runtime';
import { applyStoryLookOverlay, type StoryLookOverlay } from './story-look';
import { applySceneLookAddons, type ActiveSceneLookAddons } from './look-addons';

type StoriokeWindow = Window & {
	__STORIOKE_MODE__?: StageMode;
};

export class SceneManager {
	private readonly app: Application;
	private readonly mode: StageMode;
	private readonly root: Container;
	private resourceBaseUrl: string;
	private activeScene: IScene | null = null;
	private activeSceneMount: Container | null = null;
	private activeStoryLookOverlay: StoryLookOverlay | null = null;
	private activeLookAddons: ActiveSceneLookAddons | null = null;

	constructor(app: Application, mode: StageMode, resourceBaseUrl: string = '') {
		this.app = app;
		this.mode = mode;
		this.resourceBaseUrl = resourceBaseUrl;
		this.root = new Container();
		this.app.stage.addChild(this.root);
		setStageMode(mode);

		// Set global mode for plugins to read
		if (typeof window !== 'undefined') {
			(window as StoriokeWindow).__STORIOKE_MODE__ = this.mode;
		}
	}

	setResourceBaseUrl(url: string): void {
		this.resourceBaseUrl = url;
	}

	getResourceBaseUrl(): string {
		return this.resourceBaseUrl;
	}

	async mount(scene: IScene): Promise<void> {
		if (this.activeScene) {
			this.activeLookAddons?.destroy();
			this.activeLookAddons = null;
			this.activeScene.destroy();
			this.activeStoryLookOverlay?.destroy();
			this.activeStoryLookOverlay = null;
			this.activeSceneMount?.destroy({ children: true });
			this.activeSceneMount = null;
			this.root.removeChildren();
		}

		const designSize = scene.getDesignSize?.() ?? {
			width: DESIGN_WIDTH,
			height: DESIGN_HEIGHT
		};
		const sceneMount = new Container();
		sceneMount.label = 'scene-mount';
		this.root.addChild(sceneMount);
		this.activeSceneMount = sceneMount;

		const ctx: SceneContext = {
			app: this.app,
			root: sceneMount,
			mode: this.mode,
			designWidth: designSize.width,
			designHeight: designSize.height,
			resourceBaseUrl: this.resourceBaseUrl
		};

		this.activeScene = scene;
		await scene.mount(ctx);

		const lookAddons = scene.getLookAddons?.() ?? [];
		if (lookAddons.length > 0) {
			try {
				this.activeLookAddons = applySceneLookAddons(sceneMount, lookAddons);
			} catch (error) {
				console.warn('Failed to apply scene look addons; rendering scene without them.', error);
				this.activeLookAddons?.destroy();
				this.activeLookAddons = null;
			}
		}

		const storyLookIntensity = scene.getStoryLookIntensity?.();
		if (storyLookIntensity !== undefined) {
			try {
				this.activeStoryLookOverlay = applyStoryLookOverlay(
					sceneMount,
					storyLookIntensity,
					this.app.renderer.width,
					this.app.renderer.height
				);
			} catch (error) {
				console.warn('Failed to apply StoryLook overlay; rendering scene without it.', error);
				this.activeStoryLookOverlay?.destroy();
				this.activeStoryLookOverlay = null;
			}
		}
	}

	play(): void {
		this.activeScene?.play();
	}

	pause(): void {
		this.activeScene?.pause();
	}

	seek(progress: number): void {
		this.activeScene?.seek(progress);
	}

	getProgress(): number {
		if (!this.activeScene) return 0;
		return this.activeScene.getProgress();
	}

	getSfxControls(): SceneSfxControl[] {
		if (!this.activeScene?.getSfxControls) return [];
		return this.activeScene.getSfxControls();
	}

	triggerSfx(id: string): void {
		this.activeScene?.triggerSfx?.(id);
	}

	playSpatialSfx(): void {
		if (this.activeScene?.triggerSfx) {
			this.activeScene.triggerSfx('spatial');
			return;
		}
		this.activeScene?.playSpatialSfx?.();
	}

	playShortSfx(): void {
		if (this.activeScene?.triggerSfx) {
			this.activeScene.triggerSfx('short');
			return;
		}
		this.activeScene?.playShortSfx?.();
	}

	stopSfx(): void {
		this.activeScene?.stopSfx?.();
	}

	resize(width: number, height: number): void {
		this.app.renderer.resize(width, height);
		this.activeStoryLookOverlay?.resize(width, height);
		this.activeScene?.resize(width, height);
	}

	destroy(): void {
		this.activeLookAddons?.destroy();
		this.activeScene?.destroy();
		this.activeStoryLookOverlay?.destroy();
		this.activeScene = null;
		this.activeSceneMount = null;
		this.activeStoryLookOverlay = null;
		this.activeLookAddons = null;
		this.root.destroy({ children: true });
	}
}
