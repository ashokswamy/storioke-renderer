import { Container, Filter, GlProgram, Sprite, Texture, UniformGroup } from 'pixi.js';

export const DEFAULT_NIXON_STORY_LOOK_INTENSITY = 1;

const STORY_LOOK_CONTRAST = 1.32;
const STORY_LOOK_SATURATION = 1.45;
const STORY_LOOK_WARMTH = 0.04;

const STORY_LOOK_FRAME_ASPECT = 16 / 9;
const STORY_LOOK_VIGNETTE_ALPHA = 0.92;
const STORY_LOOK_VIGNETTE_INNER_RADIUS = 0.28;
const STORY_LOOK_VIGNETTE_OUTER_RADIUS = 0.86;

const STORY_LOOK_EDGE_SOFTNESS_ALPHA = 0.09;
const STORY_LOOK_EDGE_SOFTNESS_INNER_RADIUS = 0.7;
const STORY_LOOK_EDGE_SOFTNESS_OUTER_RADIUS = 1.0;

const STORY_LOOK_FILTER_RESOLUTION = 1;
const STORY_LOOK_OVERLAY_Z_INDEX = 100_000;
const STORY_LOOK_OVERLAY_TEXTURE_MAX_SIZE = 960;

const STORY_LOOK_VERTEX = `
in vec2 aPosition;
out vec2 vTextureCoord;

uniform vec4 uInputSize;
uniform vec4 uOutputFrame;
uniform vec4 uOutputTexture;

vec4 filterVertexPosition(void)
{
	vec2 position = aPosition * uOutputFrame.zw + uOutputFrame.xy;
	position.x = position.x * (2.0 / uOutputTexture.x) - 1.0;
	position.y = position.y * (2.0 * uOutputTexture.z / uOutputTexture.y) - uOutputTexture.z;
	return vec4(position, 0.0, 1.0);
}

vec2 filterTextureCoord(void)
{
	return aPosition * (uOutputFrame.zw * uInputSize.zw);
}

void main(void)
{
	gl_Position = filterVertexPosition();
	vTextureCoord = filterTextureCoord();
}
`;

const STORY_LOOK_FRAGMENT = `
in vec2 vTextureCoord;
out vec4 finalColor;

uniform sampler2D uTexture;

uniform float uIntensity;
uniform vec4 uGrade;
uniform vec4 uEdgeSoftness;

vec3 applyGrade(vec3 color)
{
	float contrast = mix(1.0, uGrade.x, uIntensity);
	float saturation = mix(1.0, uGrade.y, uIntensity);
	float warmth = uGrade.z * uIntensity;
	float luma = dot(color, vec3(0.2126, 0.7152, 0.0722));

	color = (color - 0.5) * contrast + 0.5;
	color = mix(vec3(luma), color, saturation);
	color.r += warmth * 0.18;
	color.g += warmth * 0.03;
	color.b -= warmth * 0.12;

	return color;
}

void main(void)
{
	vec4 source = texture(uTexture, vTextureCoord);
	vec3 color = source.rgb;
	float intensity = clamp(uIntensity, 0.0, 1.0);

	color = applyGrade(color);

	vec2 centered = vTextureCoord - vec2(0.5);
	centered.x *= ${STORY_LOOK_FRAME_ASPECT.toFixed(8)};
	float radius = length(centered);

	float edge = smoothstep(uEdgeSoftness.y, uEdgeSoftness.z, radius) * uEdgeSoftness.x * intensity;
	color = mix(color, 1.0 - (1.0 - color) * (1.0 - vec3(1.0, 0.93, 0.78)), edge);

	finalColor = vec4(clamp(color, 0.0, 1.0), source.a);
}
`;

export class StoryLookFilter extends Filter {
	constructor(intensity = DEFAULT_NIXON_STORY_LOOK_INTENSITY) {
		const clampedIntensity = Math.max(0, Math.min(1, intensity));
		const storyLookUniforms = new UniformGroup({
			uIntensity: { value: clampedIntensity, type: 'f32' },
			uGrade: {
				value: new Float32Array([STORY_LOOK_CONTRAST, STORY_LOOK_SATURATION, STORY_LOOK_WARMTH, 0]),
				type: 'vec4<f32>'
			},
			uEdgeSoftness: {
				value: new Float32Array([
					STORY_LOOK_EDGE_SOFTNESS_ALPHA,
					STORY_LOOK_EDGE_SOFTNESS_INNER_RADIUS,
					STORY_LOOK_EDGE_SOFTNESS_OUTER_RADIUS,
					0
				]),
				type: 'vec4<f32>'
			}
		});

		super({
			resolution: STORY_LOOK_FILTER_RESOLUTION,
			padding: 0,
			antialias: 'off',
			clipToViewport: true,
			glProgram: GlProgram.from({
				vertex: STORY_LOOK_VERTEX,
				fragment: STORY_LOOK_FRAGMENT,
				name: 'story-look-filter'
			}),
			resources: {
				storyLookUniforms
			}
		});
	}

	get intensity(): number {
		return this.resources.storyLookUniforms.uniforms.uIntensity;
	}

	set intensity(value: number) {
		this.resources.storyLookUniforms.uniforms.uIntensity = Math.max(0, Math.min(1, value));
	}
}

function createStoryVignetteTexture(width: number, height: number, intensity: number): Texture {
	if (typeof document === 'undefined') return Texture.WHITE;

	const scale = Math.min(1, STORY_LOOK_OVERLAY_TEXTURE_MAX_SIZE / Math.max(width, height));
	const canvas = document.createElement('canvas');
	canvas.width = Math.max(1, Math.ceil(width * scale));
	canvas.height = Math.max(1, Math.ceil(height * scale));

	const context = canvas.getContext('2d');
	if (!context) return Texture.WHITE;

	const radiusBase = Math.min(canvas.width, canvas.height);
	const gradient = context.createRadialGradient(
		canvas.width / 2,
		canvas.height / 2,
		STORY_LOOK_VIGNETTE_INNER_RADIUS * radiusBase,
		canvas.width / 2,
		canvas.height / 2,
		STORY_LOOK_VIGNETTE_OUTER_RADIUS * radiusBase
	);
	const alpha = Math.max(0, Math.min(1, STORY_LOOK_VIGNETTE_ALPHA * intensity));

	gradient.addColorStop(0, 'rgba(0, 0, 0, 0)');
	gradient.addColorStop(1, `rgba(0, 0, 0, ${alpha})`);

	context.clearRect(0, 0, canvas.width, canvas.height);
	context.fillStyle = gradient;
	context.fillRect(0, 0, canvas.width, canvas.height);

	return Texture.from(canvas);
}

export class StoryLookOverlay {
	readonly view: Container;
	private readonly vignette: Sprite;
	private vignetteTexture: Texture | null = null;
	private readonly intensity: number;

	constructor(width: number, height: number, intensity = DEFAULT_NIXON_STORY_LOOK_INTENSITY) {
		this.view = new Container();
		this.view.label = 'story-look-overlay';
		this.view.eventMode = 'none';
		this.view.interactiveChildren = false;
		this.view.zIndex = STORY_LOOK_OVERLAY_Z_INDEX;
		this.intensity = Math.max(0, Math.min(1, intensity));

		this.vignette = new Sprite(Texture.WHITE);
		this.vignette.label = 'story-look-vignette';
		this.vignette.eventMode = 'none';

		this.view.addChild(this.vignette);
		this.resize(width, height);
	}

	resize(width: number, height: number): void {
		const nextVignetteTexture = createStoryVignetteTexture(width, height, this.intensity);
		const previousVignetteTexture = this.vignetteTexture;
		this.vignetteTexture = nextVignetteTexture;
		this.vignette.texture = nextVignetteTexture;

		this.view.position.set(0, 0);
		this.vignette.position.set(0, 0);
		this.vignette.width = width;
		this.vignette.height = height;

		if (previousVignetteTexture && previousVignetteTexture !== Texture.WHITE) {
			previousVignetteTexture.destroy(true);
		}
	}

	destroy(): void {
		this.view.parent?.removeChild(this.view);
		this.view.destroy({ children: true });
		if (this.vignetteTexture && this.vignetteTexture !== Texture.WHITE) {
			this.vignetteTexture.destroy(true);
		}
		this.vignetteTexture = null;
	}
}

export function applyStoryLook(target: Container, intensity: number): StoryLookFilter | null {
	if (intensity <= 0) return null;
	const filter = new StoryLookFilter(intensity);
	target.filters = [...(target.filters ?? []), filter];
	return filter;
}

export function applyStoryLookOverlay(
	target: Container,
	intensity: number,
	width: number,
	height: number
): StoryLookOverlay | null {
	if (intensity <= 0) return null;
	const overlay = new StoryLookOverlay(width, height, intensity);
	target.sortableChildren = true;
	target.addChild(overlay.view);
	return overlay;
}

export function isNixonStoryResource(baseUrl: string): boolean {
	return baseUrl.includes('/story/nixon/') || baseUrl.includes('pixi-nixon-');
}
