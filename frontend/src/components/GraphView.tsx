import { useEffect, useRef } from "react";
import cytoscape, { type Core, type ElementDefinition, type LayoutOptions } from "cytoscape";
// @ts-expect-error — cytoscape-fcose ships no type declarations
import fcose from "cytoscape-fcose";
import { Maximize2, Minus, Plus } from "lucide-react";
import { RISK_COLOR, inrCompact } from "../lib/format";

cytoscape.use(fcose);

export interface VNode {
  id: string;
  label?: string;
  risk_level?: string;
  risk_score?: number;
  size?: number;
  focus?: boolean;
  status?: string;
}
export interface VEdge {
  id: string;
  source: string;
  target: string;
  amount: number;
  label?: string;
  suspicious?: boolean;
  order?: number;
}

export type GraphLayout = "circle" | "cose" | "breadthfirst" | "concentric";

const EDGE = "#cbbfb0";
const RED = "#cf2a2a";

/**
 * Money-flow graph (Cytoscape + fCoSE).
 * - Clusters are packed apart so each ring / fan-out reads as its own island.
 * - Labels only render once you zoom in far enough to read them (no label soup).
 * - Hover or tap a node to spotlight its neighbourhood; everything else fades.
 * - Edge thickness scales with money moved (log), flagged corridors are red.
 */
export default function GraphView({
  nodes,
  edges,
  layout = "cose",
  height = 420,
  onNodeClick,
  onEdgeClick,
  showEdgeLabels = true,
  alwaysLabels = false,
}: {
  nodes: VNode[];
  edges: VEdge[];
  layout?: GraphLayout;
  height?: number | string;
  onNodeClick?: (id: string) => void;
  onEdgeClick?: (id: string) => void;
  showEdgeLabels?: boolean;
  /** Small graphs (case drawer): always show labels regardless of zoom. */
  alwaysLabels?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const cyRef = useRef<Core | null>(null);
  const handlers = useRef({ onNodeClick, onEdgeClick });
  handlers.current = { onNodeClick, onEdgeClick };

  useEffect(() => {
    if (!ref.current) return;
    const ids = new Set(nodes.map((n) => n.id));
    const visibleEdges = edges.filter((e) => ids.has(e.source) && ids.has(e.target));
    const maxAmt = Math.max(1, ...visibleEdges.map((e) => e.amount));
    const small = alwaysLabels || nodes.length <= 14;
    const big = nodes.length > 30;

    const elements: ElementDefinition[] = [
      ...nodes.map((n) => ({
        data: {
          id: n.id,
          label: n.id,
          color: RISK_COLOR[n.risk_level ?? "LOW"] ?? "#978d84",
          size: Math.max(18, Math.min(52, n.size ?? 30)),
          focus: n.focus ? 1 : 0,
          frozen: n.status && n.status !== "ACTIVE" ? 1 : 0,
        },
      })),
      ...visibleEdges.map((e) => ({
        data: {
          id: e.id,
          source: e.source,
          target: e.target,
          label: showEdgeLabels ? (e.label ?? inrCompact(e.amount)) : "",
          suspicious: e.suspicious ? 1 : 0,
          w: 1 + 3.2 * (Math.log10(1 + e.amount) / Math.log10(1 + maxAmt)),
        },
      })),
    ];

    const layoutOpts: LayoutOptions =
      layout === "cose" || layout === "concentric"
        ? ({
            name: "fcose",
            quality: "proof",
            randomize: true,
            animate: false,
            fit: true,
            padding: 40,
            nodeSeparation: big ? 150 : 110,
            idealEdgeLength: () => (big ? 150 : 100),
            edgeElasticity: () => 0.25,
            nodeRepulsion: () => (big ? 60000 : 18000),
            gravity: big ? 0.12 : 0.3,
            gravityRangeCompound: 1.5,
            packComponents: true,
            tile: true,
            tilingPaddingVertical: 40,
            tilingPaddingHorizontal: 40,
            numIter: 3000,
          } as LayoutOptions)
        : ({ name: layout, padding: 44, animate: false, ...(layout === "breadthfirst" ? { directed: true, spacingFactor: 1.25 } : { spacingFactor: 1.05 }) } as LayoutOptions);

    const cy = cytoscape({
      container: ref.current,
      elements,
      wheelSensitivity: 0.3,
      minZoom: 0.15,
      maxZoom: 3.5,
      boxSelectionEnabled: false,
      style: [
        {
          selector: "node",
          style: {
            "background-color": "data(color)",
            "border-width": 3,
            "border-color": "#ffffff",
            width: "data(size)",
            height: "data(size)",
            label: "data(label)",
            color: "#161412",
            "font-family": "IBM Plex Mono, monospace",
            "font-size": 11,
            "font-weight": 500,
            "min-zoomed-font-size": small ? 0 : big ? 10 : 8,
            "text-valign": "bottom",
            "text-margin-y": 6,
            "text-background-color": "#faf7f2",
            "text-background-opacity": 0.9,
            "text-background-padding": "2px",
            "text-background-shape": "roundrectangle",
            "transition-property": "opacity, border-width, width, height",
            "transition-duration": 180,
          } as any,
        },
        { selector: "node[focus = 1]", style: { "border-width": 5, "border-color": "#161412", "font-weight": 700, "z-index": 20 } as any },
        { selector: "node[frozen = 1]", style: { "border-style": "dashed", "border-color": "#161412", "border-width": 2 } },
        {
          selector: "edge",
          style: {
            width: "data(w)",
            "line-color": EDGE,
            "target-arrow-color": EDGE,
            "target-arrow-shape": "triangle",
            "arrow-scale": 0.8,
            "curve-style": "bezier",
            "control-point-step-size": 28,
            opacity: 0.75,
            label: "data(label)",
            "font-size": 10,
            "min-zoomed-font-size": small ? 0 : 13,
            "font-family": "IBM Plex Mono, monospace",
            color: "#5f5750",
            "text-rotation": "autorotate",
            "text-background-color": "#ffffff",
            "text-background-opacity": 1,
            "text-background-padding": "2px",
            "text-background-shape": "roundrectangle",
            "transition-property": "opacity, line-color, width",
            "transition-duration": 180,
          } as any,
        },
        { selector: "edge[suspicious = 1]", style: { "line-color": RED, "target-arrow-color": RED, opacity: 0.9, color: "#a32020", "z-index": 5 } },
        // spotlight
        { selector: ".faded", style: { opacity: 0.1, "text-opacity": 0 } as any },
        { selector: "node.lit", style: { "min-zoomed-font-size": 0, "z-index": 30 } as any },
        { selector: "edge.lit", style: { opacity: 1, "min-zoomed-font-size": 0, "z-index": 25 } as any },
        { selector: "node:selected", style: { "border-color": "#e8590c", "border-width": 5 } },
      ],
      layout: layoutOpts,
    });

    let pinned: string | null = null;
    const spotlight = (id: string | null) => {
      cy.batch(() => {
        cy.elements().removeClass("faded lit");
        if (!id) return;
        const hood = cy.getElementById(id).closedNeighborhood();
        cy.elements().not(hood).addClass("faded");
        hood.addClass("lit");
      });
    };

    cy.on("mouseover", "node", (evt) => {
      if (ref.current) ref.current.style.cursor = "pointer";
      if (!pinned) spotlight(evt.target.id());
    });
    cy.on("mouseout", "node", () => {
      if (ref.current) ref.current.style.cursor = "default";
      if (!pinned) spotlight(null);
    });
    cy.on("mouseover", "edge", () => ref.current && (ref.current.style.cursor = "pointer"));
    cy.on("mouseout", "edge", () => ref.current && (ref.current.style.cursor = "default"));
    cy.on("tap", "node", (evt) => {
      pinned = evt.target.id();
      spotlight(pinned);
      handlers.current.onNodeClick?.(evt.target.id());
    });
    cy.on("tap", "edge", (evt) => handlers.current.onEdgeClick?.(evt.target.id()));
    cy.on("tap", (evt) => {
      if (evt.target === cy) {
        pinned = null;
        spotlight(null);
      }
    });
    cy.one("layoutstop", () => cy.fit(undefined, 40));
    cy.fit(undefined, 40);
    cyRef.current = cy;
    return () => cy.destroy();
  }, [nodes, edges, layout, showEdgeLabels, alwaysLabels]);

  const zoom = (f: number) => {
    const cy = cyRef.current;
    if (!cy) return;
    cy.animate({ zoom: { level: cy.zoom() * f, position: { x: cy.width() / 2, y: cy.height() / 2 } } as any, duration: 200 });
  };

  return (
    <div className="relative">
      <div ref={ref} style={{ height }} className="rise grid-bg w-full rounded-[20px] bg-ink-850" />
      <div className="absolute right-3 bottom-3 flex flex-col overflow-hidden rounded-full bg-white shadow-md ring-1 ring-line">
        <button aria-label="Zoom in" className="grid size-9 place-items-center text-muted hover:bg-ink-800 hover:text-fg" onClick={() => zoom(1.3)}>
          <Plus className="size-4" />
        </button>
        <button aria-label="Zoom out" className="grid size-9 place-items-center text-muted hover:bg-ink-800 hover:text-fg" onClick={() => zoom(1 / 1.3)}>
          <Minus className="size-4" />
        </button>
        <button aria-label="Fit to view" className="grid size-9 place-items-center border-t border-line text-muted hover:bg-ink-800 hover:text-fg" onClick={() => cyRef.current?.animate({ fit: { eles: cyRef.current.elements(), padding: 40 }, duration: 300 } as any)}>
          <Maximize2 className="size-3.5" />
        </button>
      </div>
      {!alwaysLabels && nodes.length > 14 && (
        <p className="pointer-events-none absolute bottom-3 left-3 rounded-full bg-white/90 px-3 py-1 text-[11px] text-muted ring-1 ring-line">
          Scroll to zoom · labels appear as you zoom in · hover a node to spotlight it
        </p>
      )}
    </div>
  );
}
