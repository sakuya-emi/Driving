export interface Sample {
  time: number;
  engine: number;
  input: number | null;
}

export function drawGraph(canvas: HTMLCanvasElement, samples: readonly Sample[]) {
  const { width, height } = canvas.getBoundingClientRect();
  const context = canvas.getContext("2d");
  if (!context || width === 0 || height === 0) return;
  const scale = window.devicePixelRatio || 1;
  const pixelWidth = Math.round(width * scale);
  const pixelHeight = Math.round(height * scale);
  if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
    canvas.width = pixelWidth;
    canvas.height = pixelHeight;
  }
  context.setTransform(scale, 0, 0, scale, 0, 0);
  context.clearRect(0, 0, width, height);
  const left = 45;
  const right = width - 13;
  const top = 16;
  const bottom = height - 24;
  const end = Math.max(4, samples.at(-1)?.time ?? 0);
  const start = Math.max(0, end - 10);
  const maximum = Math.max(2000, ...samples.map(sample => Math.max(sample.engine, sample.input ?? 0)));
  const minimum = Math.min(0, ...samples.map(sample => sample.input ?? 0));
  const low = Math.floor(minimum / 1000) * 1000;
  const high = Math.ceil(maximum / 1000) * 1000;
  const x = (time: number) => left + (time - start) / (end - start) * (right - left);
  const y = (rpm: number) => bottom - (rpm - low) / (high - low) * (bottom - top);
  context.font = "10px system-ui, sans-serif";
  context.fillStyle = "#52665c";
  context.strokeStyle = "#dce3d8";
  context.lineWidth = 1;
  context.setLineDash([]);
  context.textAlign = "right";
  context.fillText("rpm", left - 6, 9);
  for (let i = 0; i <= 4; i++) {
    const rpm = low + (high - low) * i / 4;
    context.beginPath();
    context.moveTo(left, y(rpm));
    context.lineTo(right, y(rpm));
    context.stroke();
    context.fillText(String(rpm), left - 6, y(rpm) + 3);
  }
  context.textAlign = "center";
  for (let i = 0; i <= 4; i++) {
    const time = start + (end - start) * i / 4;
    context.fillText(`${time.toFixed(1)} s`, x(time), height - 5);
  }

  context.save();
  context.beginPath();
  context.rect(left - 1, top - 4, right - left + 2, bottom - top + 8);
  context.clip();
  function line(key: "engine" | "input", color: string, dash: number[]) {
    if (!context) return;
    context.strokeStyle = color;
    context.lineWidth = 2.3;
    context.setLineDash(dash);
    context.beginPath();
    let previous = false;
    for (const sample of samples) {
      const rpm = sample[key];
      if (rpm === null) {
        previous = false;
        continue;
      }
      if (previous) context.lineTo(x(sample.time), y(rpm));
      else context.moveTo(x(sample.time), y(rpm));
      previous = true;
    }
    context.stroke();
    const last = samples.at(-1);
    if (last && last[key] !== null) {
      context.fillStyle = color;
      context.beginPath();
      context.arc(x(last.time), y(last[key]), 3, 0, 2 * Math.PI);
      context.fill();
    }
  }
  line("engine", "#145f49", []);
  line("input", "#a64f27", [5, 4]);
  context.restore();
}
