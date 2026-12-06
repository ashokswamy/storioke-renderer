import { Container } from 'pixi.js';
import type { Application } from 'pixi.js';
import gsap from 'gsap';
import type {
	IScene,
	SceneContext,
	SceneSfxControl,
	SceneTransitionOptions,
	StageMode
} from './scene-types';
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
	private mountGen = 0;
	private activeTransitionTween: gsap.core.Tween | null = null;
	private pendingCleanup: (() => void) | null = null;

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

	private cleanupScene(
		scene: IScene | null,
		mount: Container | null,
		storyLook: StoryLookOverlay | null,
		lookAddons: ActiveSceneLookAddons | null
	): void {
		lookAddons?.destroy();
		scene?.destroy();
		storyLook?.destroy();
		if (mount) {
			mount.parent?.removeChild(mount);
			mount.destroy({ children: true });
		}
	}

	async mount(
		scene: IScene,
		transition: SceneTransitionOptions = { type: 'crossfade', durationMs: 500 }
	): Promise<void> {
		const gen = ++this.mountGen;
		const transitionType = transition.type ?? 'crossfade';
		const durationSec = Math.max(0, (transition.durationMs ?? 500) / 1000);

		const prevScene = this.activeScene;
		const prevMount = this.activeSceneMount;
		const prevStoryLook = this.activeStoryLookOverlay;
		const prevLookAddons = this.activeLookAddons;

		const designSize = scene.getDesignSize?.() ?? {
			width: DESIGN_WIDTH,
			height: DESIGN_HEIGHT
		};

		// Mount the incoming scene into a new hidden container ABOVE the previous scene
		// so the old scene stays visible while textures/videos load (zero black dip).
		const nextMount = new Container();
		nextMount.label = 'scene-mount';
		nextMount.alpha = prevMount ? 0 : 1;
		this.root.addChild(nextMount);

		const ctx: SceneContext = {
			app: this.app,
			root: nextMount,
			mode: this.mode,
			designWidth: designSize.width,
			designHeight: designSize.height,
			resourceBaseUrl: this.resourceBaseUrl
		};

		let nextLookAddons: ActiveSceneLookAddons | null = null;
		let nextStoryLook: StoryLookOverlay | null = null;

		try {
			await scene.mount(ctx);

			// If a newer mount() superseded this one while loading, discard cleanly
			if (gen !== this.mountGen) {
				this.cleanupScene(scene, nextMount, null, null);
				return;
			}

			const lookAddons = scene.getLookAddons?.() ?? [];
			if (lookAddons.length > 0) {
				try {
					nextLookAddons = applySceneLookAddons(nextMount, lookAddons);
				} catch (error) {
					console.warn('Failed to apply scene look addons; rendering scene without them.', error);
					nextLookAddons?.destroy();
					nextLookAddons = null;
				}
			}

			const storyLookIntensity = scene.getStoryLookIntensity?.();
			if (storyLookIntensity !== undefined) {
				try {
					nextStoryLook = applyStoryLookOverlay(
						nextMount,
						storyLookIntensity,
						this.app.renderer.width,
						this.app.renderer.height
					);
				} catch (error) {
					console.warn('Failed to apply StoryLook overlay; rendering scene without it.', error);
					nextStoryLook?.destroy();
					nextStoryLook = null;
				}
			}

			// Size the incoming scene before revealing it
			nextStoryLook?.resize(this.app.renderer.width, this.app.renderer.height);
			scene.resize(this.app.renderer.width, this.app.renderer.height);
		} catch (err) {
			this.cleanupScene(scene, nextMount, nextStoryLook, nextLookAddons);
			throw err;
		}

		// Cancel any in-progress transition tween and clean up its outgoing scene before swapping
		this.activeTransitionTween?.kill();
		this.activeTransitionTween = null;
		this.pendingCleanup?.();
		this.pendingCleanup = null;

		this.activeScene = scene;
		this.activeSceneMount = nextMount;
		this.activeStoryLookOverlay = nextStoryLook;
		this.activeLookAddons = nextLookAddons;

		if (!prevMount || transitionType === 'cut' || durationSec === 0) {
			nextMount.alpha = 1;
			this.cleanupScene(prevScene, prevMount, prevStoryLook, prevLookAddons);
			return;
		}

		if (transitionType === 'fade-black') {
			const half = durationSec / 2;
			await new Promise<void>((resolve) => {
				this.activeTransitionTween = gsap.to(prevMount, {
					alpha: 0,
					duration: half,
					ease: 'power1.inOut',
					onComplete: () => {
						this.cleanupScene(prevScene, prevMount, prevStoryLook, prevLookAddons);
						if (gen !== this.mountGen) {
							resolve();
							return;
						}
						this.activeTransitionTween = gsap.to(nextMount, {
							alpha: 1,
							duration: half,
							ease: 'power1.inOut',
							onComplete: () => {
								this.activeTransitionTween = null;
								resolve();
							}
						});
					}
				});
			});
			return;
		}

		// Default: true crossfade — dissolve incoming scene (0 → 1) directly over the previous scene
		// so there is never a black dip between scenes.
		const cleanupPrev = () => {
			this.pendingCleanup = null;
			this.cleanupScene(prevScene, prevMount, prevStoryLook, prevLookAddons);
		};
		this.pendingCleanup = cleanupPrev;
		this.activeTransitionTween = gsap.to(nextMount, {
			alpha: 1,
			duration: durationSec,
			ease: 'power1.inOut',
			onComplete: () => {
				this.activeTransitionTween = null;
				cleanupPrev();
			}
		});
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

	getDuration(): number | null {
		const scene = this.activeScene as (IScene & Record<string, unknown>) | null;
		if (!scene) return null;

		if (typeof scene.getDuration === 'function') {
			const d = scene.getDuration();
			if (Number.isFinite(d) && d > 0) return d;
		}

		const tl = scene.timeline as { duration?: () => number } | null | undefined;
		if (tl && typeof tl.duration === 'function') {
			const d = tl.duration();
			if (Number.isFinite(d) && d > 0) return d;
		}

		for (const key of ['videoEl', 'video', 'bgVideo', 'backgroundVideo']) {
			const v = scene[key] as { duration?: number } | null | undefined;
			if (v && typeof v.duration === 'number' && Number.isFinite(v.duration) && v.duration > 0) {
				return v.duration;
			}
		}

		const durSec = scene.durationSec;
		if (typeof durSec === 'number' && Number.isFinite(durSec) && durSec > 0) {
			return durSec;
		}

		return null;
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
		this.mountGen++;
		this.activeTransitionTween?.kill();
		this.activeTransitionTween = null;
		this.pendingCleanup?.();
		this.pendingCleanup = null;
		this.cleanupScene(
			this.activeScene,
			this.activeSceneMount,
			this.activeStoryLookOverlay,
			this.activeLookAddons
		);
		this.activeScene = null;
		this.activeSceneMount = null;
		this.activeStoryLookOverlay = null;
		this.activeLookAddons = null;
		this.root.destroy({ children: true });
	}
}
