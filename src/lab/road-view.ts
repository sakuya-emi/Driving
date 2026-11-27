import { sceneryDepth } from "./road-position";

export interface RoadView {
  distance: number;
  grade: number;
  suspension: number;
}

export function createRoadFallback(canvas: HTMLCanvasElement) {
  const context = canvas.getContext("2d");
  if (!context) return () => {};
  let state: RoadView = { distance: 0, grade: 0, suspension: 0 };
  let width = 0;
  let height = 0;
  const polygon = (color: string, points: [number, number][]) => {
    context.fillStyle = color;
    context.beginPath();
    points.forEach(([x, y], i) => { if (i === 0) context.moveTo(x, y); else context.lineTo(x, y); });
    context.closePath();
    context.fill();
  };
  function render() {
    if (!context || !width || !height || canvas.hidden) return;
    context.clearRect(0, 0, width, height);
    const horizon = height * (.44 + state.grade * .8 + state.suspension * .035);
    const center = width * .53;
    const projection = height * .7;
    function project(x: number, y: number, depth: number): [number, number] {
      const scale = projection / depth;
      return [center + (x + 1.43) * scale, horizon + (1.55 - y) * scale];
    }

    for (let i = 0; i < 9; i++) {
      const x = i * width / 8;
      polygon(i % 2 ? "#68516d" : "#795970",
        [[x - width * .18, horizon], [x, horizon - height * (.08 + (i % 3) * .035)], [x + width * .18, horizon]]);
    }
    context.fillStyle = "#5b4353";
    context.fillRect(0, horizon, width, height - horizon);
    polygon("#393542", [project(-4.1, 0, .4), project(-4.1, 0, 180), project(4.1, 0, 180), project(4.1, 0, .4)]);
    for (const [x, color] of [[-3.85, "#ead4b8"], [-.1, "#e6a458"], [.1, "#e6a458"], [3.85, "#ead4b8"]] as const) {
      polygon(color, [project(x - .045, 0, .4), project(x - .045, 0, 180),
        project(x + .045, 0, 180), project(x + .045, 0, .4)]);
    }
    for (const side of [-1, 1]) {
      const rail = side * 5.3;
      polygon("#9b8793", [project(rail, .50, .4), project(rail, .50, 180),
        project(rail, .71, 180), project(rail, .71, .4)]);
      for (let i = 15; i >= 0; i--) {
        const depth = sceneryDepth(state.distance, 10, i);
        if (depth < .6) continue;
        const slot = Math.floor(state.distance / 10) + i + 1;
        const treeX = side * (7.5 + Math.abs(slot) % 3);
        polygon("#342d3d", [project(treeX - .13, 0, depth), project(treeX - .13, 1.4, depth),
          project(treeX + .13, 1.4, depth), project(treeX + .13, 0, depth)]);
        polygon("#343c43", [project(treeX - 1.15, 1, depth), project(treeX, 4.1, depth), project(treeX + 1.15, 1, depth)]);
        polygon("#5b4a55", [project(rail - .08, 0, depth), project(rail - .08, .72, depth),
          project(rail + .08, .72, depth), project(rail + .08, 0, depth)]);
        polygon("#ffdb95", [project(side * .10 - .045, .02, depth - .16),
          project(side * .10 - .045, .02, depth + .16), project(side * .10 + .045, .02, depth + .16),
          project(side * .10 + .045, .02, depth - .16)]);
        polygon("#ffb96e", [project(rail - .12, .56, depth - .05), project(rail - .12, .72, depth - .05),
          project(rail + .12, .72, depth - .05), project(rail + .12, .56, depth - .05)]);
      }
    }
  }
  new ResizeObserver(() => {
    const { clientWidth, clientHeight } = canvas;
    if (!clientWidth || !clientHeight) return;
    width = canvas.width = clientWidth;
    height = canvas.height = clientHeight;
    render();
  }).observe(canvas);

  return (next: RoadView) => {
    if (next.distance === state.distance && next.grade === state.grade && next.suspension === state.suspension) return;
    state = next;
    render();
  };
}
