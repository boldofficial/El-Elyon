'use client';

import React, {useCallback, useEffect, useRef, useState} from 'react';
import {Eraser, PenLine, Type} from 'lucide-react';

export type SignatureValue =
	| {signatureKind: 'drawn'; signatureImage: string}
	| {signatureKind: 'typed'; typedSignature: string}
	| null;

/**
 * Draw (finger, stylus, mouse) or type a signature. Emits a PNG data URL for
 * drawn signatures, cropped to the ink and capped in size, or the typed name.
 * Typing is offered for anyone who cannot draw (accessibility).
 */
export default function SignaturePad({
	signerName,
	onChange,
	disabled
}: {
	signerName: string;
	onChange: (value: SignatureValue) => void;
	disabled?: boolean;
}) {
	const [mode, setMode] = useState<'draw' | 'type'>('draw');
	const [typed, setTyped] = useState('');
	const [hasInk, setHasInk] = useState(false);
	const canvasRef = useRef<HTMLCanvasElement>(null);
	const drawing = useRef(false);
	const last = useRef<{x: number; y: number} | null>(null);
	const bounds = useRef({minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity});

	const setupCanvas = useCallback(() => {
		const canvas = canvasRef.current;
		if (!canvas) return;
		const ratio = Math.min(window.devicePixelRatio || 1, 2);
		const rect = canvas.getBoundingClientRect();
		canvas.width = Math.round(rect.width * ratio);
		canvas.height = Math.round(rect.height * ratio);
		const ctx = canvas.getContext('2d');
		if (!ctx) return;
		ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
		ctx.lineCap = 'round';
		ctx.lineJoin = 'round';
		ctx.lineWidth = 2.2;
		ctx.strokeStyle = '#111827';
		bounds.current = {minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity};
	}, []);

	// Keep the latest callback without re-running the canvas setup (which
	// would wipe the ink) whenever the parent re-renders.
	const onChangeRef = useRef(onChange);
	useEffect(() => {
		onChangeRef.current = onChange;
	}, [onChange]);

	useEffect(() => {
		if (mode !== 'draw') return;
		setupCanvas();
		// Resizing changes the canvas scale, so start the signature over.
		const onResize = () => {
			setupCanvas();
			setHasInk(false);
			onChangeRef.current(null);
		};
		window.addEventListener('resize', onResize);
		return () => window.removeEventListener('resize', onResize);
	}, [mode, setupCanvas]);

	const point = (ev: React.PointerEvent<HTMLCanvasElement>) => {
		const rect = ev.currentTarget.getBoundingClientRect();
		return {x: ev.clientX - rect.left, y: ev.clientY - rect.top};
	};

	const grow = (p: {x: number; y: number}) => {
		const b = bounds.current;
		b.minX = Math.min(b.minX, p.x);
		b.minY = Math.min(b.minY, p.y);
		b.maxX = Math.max(b.maxX, p.x);
		b.maxY = Math.max(b.maxY, p.y);
	};

	const exportInk = useCallback(() => {
		const canvas = canvasRef.current;
		if (!canvas) return null;
		const ratio = canvas.width / canvas.getBoundingClientRect().width;
		const b = bounds.current;
		const pad = 8;
		const sx = Math.max(0, Math.floor((b.minX - pad) * ratio));
		const sy = Math.max(0, Math.floor((b.minY - pad) * ratio));
		const sw = Math.min(canvas.width - sx, Math.ceil((b.maxX - b.minX + pad * 2) * ratio));
		const sh = Math.min(canvas.height - sy, Math.ceil((b.maxY - b.minY + pad * 2) * ratio));
		if (sw <= 0 || sh <= 0) return null;
		// Scale down so the PNG stays well under the server's size cap.
		const scale = Math.min(1, 600 / sw, 200 / sh);
		const out = document.createElement('canvas');
		out.width = Math.max(1, Math.round(sw * scale));
		out.height = Math.max(1, Math.round(sh * scale));
		out.getContext('2d')?.drawImage(canvas, sx, sy, sw, sh, 0, 0, out.width, out.height);
		return out.toDataURL('image/png');
	}, []);

	const onPointerDown = (ev: React.PointerEvent<HTMLCanvasElement>) => {
		if (disabled) return;
		ev.currentTarget.setPointerCapture(ev.pointerId);
		drawing.current = true;
		const p = point(ev);
		last.current = p;
		grow(p);
		const ctx = ev.currentTarget.getContext('2d');
		ctx?.beginPath();
		ctx?.arc(p.x, p.y, 1.1, 0, Math.PI * 2);
		ctx?.fill();
	};

	const onPointerMove = (ev: React.PointerEvent<HTMLCanvasElement>) => {
		if (!drawing.current || !last.current) return;
		const ctx = ev.currentTarget.getContext('2d');
		const p = point(ev);
		ctx?.beginPath();
		ctx?.moveTo(last.current.x, last.current.y);
		ctx?.lineTo(p.x, p.y);
		ctx?.stroke();
		last.current = p;
		grow(p);
	};

	const onPointerUp = () => {
		if (!drawing.current) return;
		drawing.current = false;
		last.current = null;
		const b = bounds.current;
		// Ignore taps: require a little actual ink.
		const enough = b.maxX - b.minX > 20 || b.maxY - b.minY > 12;
		setHasInk(enough);
		const img = enough ? exportInk() : null;
		onChange(img ? {signatureKind: 'drawn', signatureImage: img} : null);
	};

	const clear = () => {
		setupCanvas();
		setHasInk(false);
		onChange(null);
	};

	const switchMode = (next: 'draw' | 'type') => {
		setMode(next);
		setHasInk(false);
		onChange(next === 'type' && typed.trim().length >= 2 ? {signatureKind: 'typed', typedSignature: typed.trim()} : null);
	};

	const tab = (active: boolean) =>
		`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium ${
			active ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-600 hover:text-gray-900'
		}`;

	return (
		<div>
			<div className="mb-2 inline-flex rounded-lg bg-gray-100 p-1" role="tablist" aria-label="How to sign">
				<button type="button" role="tab" aria-selected={mode === 'draw'} className={tab(mode === 'draw')} onClick={() => switchMode('draw')}>
					<PenLine className="h-4 w-4" /> Draw
				</button>
				<button type="button" role="tab" aria-selected={mode === 'type'} className={tab(mode === 'type')} onClick={() => switchMode('type')}>
					<Type className="h-4 w-4" /> Type
				</button>
			</div>

			{mode === 'draw' ? (
				<div>
					<div className="relative rounded-lg border-2 border-dashed border-gray-300 bg-white">
						<canvas
							ref={canvasRef}
							className="block h-40 w-full touch-none select-none"
							aria-label={`Signature area for ${signerName}. Draw with your finger, a stylus or the mouse, or switch to Type.`}
							onPointerDown={onPointerDown}
							onPointerMove={onPointerMove}
							onPointerUp={onPointerUp}
							onPointerCancel={onPointerUp}
						/>
						<div className="pointer-events-none absolute inset-x-6 bottom-8 border-b border-gray-300" aria-hidden />
						{!hasInk && (
							<span className="pointer-events-none absolute inset-x-0 top-1/2 -translate-y-1/2 text-center text-sm text-gray-400" aria-hidden>
								Sign here
							</span>
						)}
					</div>
					<div className="mt-1.5 flex justify-end">
						<button type="button" onClick={clear} disabled={!hasInk} className="inline-flex items-center gap-1 text-sm text-gray-600 hover:text-gray-900 disabled:opacity-40">
							<Eraser className="h-4 w-4" /> Clear
						</button>
					</div>
				</div>
			) : (
				<div>
					<label htmlFor="typed-signature" className="mb-1 block text-sm font-medium text-gray-800">
						Type your full name
					</label>
					<input
						id="typed-signature"
						className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
						value={typed}
						disabled={disabled}
						autoComplete="name"
						placeholder={signerName}
						onChange={(ev) => {
							setTyped(ev.target.value);
							const v = ev.target.value.trim();
							onChange(v.length >= 2 ? {signatureKind: 'typed', typedSignature: v} : null);
						}}
					/>
					{typed.trim() && (
						<p className="mt-2 rounded-md border border-gray-200 bg-white px-4 py-3 text-2xl text-gray-900" style={{fontFamily: '"Brush Script MT", "Segoe Script", cursive'}} aria-hidden>
							{typed}
						</p>
					)}
				</div>
			)}
		</div>
	);
}
