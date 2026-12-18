const standard = "volc05/seedance-2-0-tj";
const fast = "volc05/seedance-2-0-fast-tj";
const mini = "volc05/seedance-2-0-mini-tj";
const advanced = "volc05/seedance-2-5-tj";
const happyWan = ["happywan-tj", "happywan-prime-tj"];
const models = [standard, fast, mini, advanced].concat(happyWan);
const wanResolutions = ["480p", "720p", "1080p"];
const basicResolutions = ["480p", "720p"];
const fullResolutions = ["480p", "720p", "1080p", "4k"];

function videoSchema(resolutions) {
  return {
    seconds: {
      type: "number", unit: "second",
      description: { en: "Video generation unit price", zh: "视频生成单价" },
    },
    video_input: {
      enum: ["none", "video"],
      enumLabels: { none: { en: "No reference video", zh: "无参考视频" }, video: { en: "With reference video", zh: "有参考视频" } },
      description: { en: "Reference video input", zh: "参考视频输入" },
    },
    resolution: {
      enum: resolutions,
      description: { en: "Output video resolution", zh: "输出视频分辨率" },
    },
  };
}

const examples = [{ label: "720p · 5s", facts: { seconds: 5, video_input: "none", resolution: "720p" } }];

export const meta = {
  apiVersion: 1,
  key: "exai-dianming",
  name: { en: "Dianming Video", zh: "典名视频" },
  description: { en: "Generate Seedance and HappyWan videos from text and media references", zh: "通过典名接入 Seedance 和 HappyWan 视频生成" },
  version: "2.2.0",
  author: { name: "EXAI" },
  baseUrl: "https://api.aa.com.cn",
  icon: "Doubao.Color",
  models: models,
  fetchMode: "per_task",
  routes: [
    { method: "POST", path: "/api/v1/video/generation", type: "submit", decode: "createTask", render: "presentTask" },
    { method: "GET", path: "/api/v1/task/:task_id", type: "query", render: "presentTask" },
  ],
  usageSchema: videoSchema(fullResolutions),
  usageExamples: examples,
  usageProfiles: [
    { models: [fast, mini], schema: videoSchema(basicResolutions), examples: examples },
    { models: happyWan, schema: videoSchema(wanResolutions), examples: examples },
  ],
};

const fields = [
  "model", "content", "duration", "resolution", "ratio", "watermark", "generate_audio",
  "execution_expires_after", "safety_identifier", "output_format", "omni_reference_task_type",
];

function createHappyWanTask(req, multipart) {
  const allowed = ["model", "content", "resolution", "duration", "ratio", "omni_reference_task_type"];
  for (const key of Object.keys(req)) {
    if (!allowed.includes(key)) throw new Error("Unsupported HappyWan field: " + key);
  }
  const duration = req.duration === undefined ? 5 : req.duration;
  if (!Number.isInteger(duration) || duration < 4 || duration > 45) throw new Error("duration must be an integer from 4 to 45");
  const resolution = req.resolution === undefined ? "720p" : req.resolution;
  if (!wanResolutions.includes(resolution)) throw new Error("Unsupported HappyWan resolution");
  if (!Array.isArray(req.content)) throw new Error("content must be an array");
  const roles = { image_url: ["first_frame", "last_frame", "reference_image"], video_url: ["reference_video"], audio_url: ["reference_audio"] };
  const counts = { first_frame: 0, last_frame: 0, reference_image: 0, reference_video: 0, reference_audio: 0 };
  let hasText = false;
  for (const item of req.content) {
    if (!item || typeof item !== "object") throw new Error("Invalid content item");
    if (item.type === "text") {
      if (typeof item.text !== "string" || !item.text.trim() || item.text.length > 20000) throw new Error("Invalid HappyWan prompt");
      hasText = true;
      continue;
    }
    if (!Object.keys(roles).includes(item.type) || !roles[item.type].includes(item.role)) throw new Error("Invalid media role");
    const media = item[item.type];
    if (!multipart && (!media || typeof media.url !== "string" || !media.url.trim())) throw new Error("Missing media URL");
    counts[item.role]++;
  }
  if (!hasText) throw new Error("HappyWan requires a text prompt");
  const images = counts.reference_image;
  const videos = counts.reference_video;
  const audios = counts.reference_audio;
  if (images > 50 || videos > 10 || audios > 10) throw new Error("Too many HappyWan references");
  if (counts.first_frame > 1 || counts.last_frame > counts.first_frame) throw new Error("Invalid first or last frame");
  if (counts.first_frame && (images || videos || audios)) throw new Error("Frames cannot be mixed with references");
  if (audios && !images && !videos) throw new Error("Audio requires a reference image or video");
  const mode = req.omni_reference_task_type;
  if (mode !== undefined && !["auto", "reference", "edit", "extend"].includes(mode)) throw new Error("Invalid task type");
  if (!videos && (mode === "extend" || req.ratio === "adaptive")) throw new Error("A reference video is required");
  if (req.ratio !== undefined && !["16:9", "4:3", "1:1", "3:4", "9:16", "21:9", "adaptive"].includes(req.ratio)) throw new Error("Invalid aspect ratio");
  const action = videos ? "video_to_video" : images || counts.first_frame ? "image_to_video" : "text_to_video";
  const body = Object.assign({}, req, { duration: duration, resolution: resolution });
  return { kind: "submit", model: req.model, action: action, requestBody: body };
}

function videoForm(body) {
  const req = { content: [] };
  for (const key of Object.keys(body.fields || {})) {
    const values = body.fields[key];
    if (values.length !== 1) throw new Error(key + " must be provided once");
    const value = values[0];
    if (key === "prompt") {
      req.content.push({ type: "text", text: value });
    } else if (key === "duration" || key === "execution_expires_after") {
      if (!/^-?\d+$/.test(value)) throw new Error(key + " must be an integer");
      req[key] = Number(value);
    } else if (key === "generate_audio" || key === "watermark") {
      if (value !== "true" && value !== "false") throw new Error(key + " must be boolean");
      req[key] = value === "true";
    } else if (fields.includes(key) && key !== "content") {
      req[key] = value;
    } else {
      throw new Error("Unsupported video form field: " + key);
    }
  }
  const files = body.files || [];
  if (!files.length) throw new Error("An image upload is required");
  const frames = {};
  const references = [];
  const formats = ["jpeg", "png", "webp", "bmp", "tiff", "gif", "heic", "heif"];
  let encodedBytes = 0;
  for (const file of files) {
    const role = file.field === "image" ? "first_frame" : file.field;
    if (!["first_frame", "last_frame", "reference_image"].includes(role)) throw new Error("Unexpected image field: " + file.field);
    let mime = (file.mimeType || "").split(";")[0].trim().toLowerCase();
    if (!mime || mime === "application/octet-stream") {
      const ext = file.filename.split(".").pop().toLowerCase();
      mime = "image/" + (ext === "jpg" ? "jpeg" : ext);
    }
    if (!mime.startsWith("image/") || !formats.includes(mime.slice(6))) throw new Error("Unsupported image format");
    if (!file.size || file.size >= 30 * 1024 * 1024) throw new Error("Each image must be non-empty and smaller than 30 MB");
    encodedBytes += 4 * Math.ceil(file.size / 3);
    const url = { __fileRef: file.ref, encoding: "dataUrl", mimeType: mime };
    const item = { type: "image_url", role: role, image_url: { url: url } };
    if (role === "reference_image") references.push(item);
    else {
      if (frames[role]) throw new Error("Duplicate " + role);
      frames[role] = item;
    }
  }
  if (frames.last_frame && !frames.first_frame) throw new Error("A last frame requires a first frame");
  if (frames.first_frame && references.length) throw new Error("Frames cannot be mixed with reference images");
  if (frames.first_frame) req.content.push(frames.first_frame);
  if (frames.last_frame) req.content.push(frames.last_frame);
  req.content = req.content.concat(references);
  if (!happyWan.includes(req.model) && encodedBytes >= 64 * 1024 * 1024) throw new Error("Encoded images exceed the 64 MB request limit");
  return req;
}

function createTask(ctx) {
  const multipart = ctx.body.kind === "multipart";
  const req = multipart ? videoForm(ctx.body) : ctx.body.value;
  if (!req || typeof req !== "object" || Array.isArray(req)) {
    throw new Error("A JSON object is required");
  }
  if (happyWan.includes(req.model)) return createHappyWanTask(req, multipart);
  for (const key of Object.keys(req)) {
    if (!fields.includes(key)) throw new Error("Unsupported video field: " + key);
  }
  if (!models.includes(req.model)) throw new Error("Unsupported Seedance model");
  const is25 = req.model === advanced;
  const maxSeconds = is25 ? 30 : 15;
  const duration = req.duration === undefined ? (is25 ? -1 : 5) : req.duration;
  if (duration !== -1 && (!Number.isInteger(duration) || duration < 4 || duration > maxSeconds)) {
    throw new Error("duration must be -1 or an integer from 4 to " + maxSeconds);
  }
  const resolutions = req.model === fast || req.model === mini ? basicResolutions : fullResolutions;
  const resolution = req.resolution === undefined ? "720p" : req.resolution;
  if (!resolutions.includes(resolution)) throw new Error("Unsupported resolution for this model");
  const ratio = req.ratio === undefined ? "adaptive" : req.ratio;
  if (!["16:9", "4:3", "1:1", "3:4", "9:16", "21:9", "adaptive"].includes(ratio)) {
    throw new Error("Invalid aspect ratio");
  }
  for (const flag of ["generate_audio", "watermark"]) {
    if (req[flag] !== undefined && typeof req[flag] !== "boolean") throw new Error(flag + " must be boolean");
  }
  if (req.output_format !== undefined && (!is25 || !["mp4", "mov"].includes(req.output_format))) {
    throw new Error("output_format requires Seedance 2.5 and mp4 or mov");
  }
  if (!Array.isArray(req.content) || !req.content.length) throw new Error("content must be a non-empty array");
  let images = 0;
  let videos = 0;
  let audios = 0;
  let firstFrame = false;
  for (const item of req.content) {
    if (!item || typeof item !== "object") throw new Error("Invalid content item");
    if (item.type === "text") {
      if (typeof item.text !== "string" || !item.text.trim()) throw new Error("text is required");
      continue;
    }
    if (!["image_url", "video_url", "audio_url"].includes(item.type)) throw new Error("Unsupported content type");
    const media = item[item.type];
    if (!multipart && (!media || typeof media.url !== "string" || !media.url.trim())) throw new Error("Missing media URL");
    if (item.type === "image_url") {
      images++;
      if (!item.role || item.role === "first_frame") firstFrame = true;
    } else if (item.type === "video_url") {
      videos++;
    } else {
      audios++;
    }
  }
  if (images > (is25 ? 30 : 9) || videos > (is25 ? 10 : 3) || audios > (is25 ? 10 : 3)) {
    throw new Error("Too many references for this model");
  }
  if (!is25 && audios && !images && !videos) throw new Error("Audio requires an image or video on Seedance 2.0");
  const mode = req.omni_reference_task_type;
  if (mode !== undefined && (!is25 || !["auto", "reference", "edit", "extend"].includes(mode))) {
    throw new Error("Unsupported omni_reference_task_type");
  }
  if ((mode === "edit" || mode === "extend") && !videos) throw new Error("A reference video is required");
  if (mode === "edit" && duration !== -1) throw new Error("Video editing requires duration -1");
  if (is25 && (firstFrame || mode === "edit" || mode === "extend") && ratio !== "adaptive") {
    throw new Error("Use adaptive ratio with a first frame, edit or extend");
  }
  const action = videos ? "video_to_video" : images ? "image_to_video" : "text_to_video";
  const body = Object.assign({}, req, { duration: duration, resolution: resolution, ratio: ratio });
  return { kind: "submit", model: req.model, action: action, requestBody: body };
}

function presentTask(ctx, task) {
  const snapshot = task.data || {};
  const data = snapshot.data || {};
  const completed = task.status === "SUCCESS";
  const failed = task.status === "FAILURE";
  const states = { SUCCESS: "succeeded", FAILURE: "failed", IN_PROGRESS: "running" };
  const video = ctx.artifacts && ctx.artifacts.video;
  return {
    code: 200,
    message: failed ? "Video generation failed" : "success",
    request_id: snapshot.request_id || task.task_id,
    data: {
      task_id: task.task_id,
      task_status: states[task.status] || "queued",
      urls: completed && video ? [video.url] : [],
      usage: completed ? data.usage || {} : {},
      expired: data.expired || "",
    },
  };
}

export const native = {
  createTask: createTask,
  presentTask: presentTask,
  error: function (_ctx, error) {
    return { code: error.status || 400, message: error.message };
  },
};

export function buildSubmitRequest(ctx) {
  return {
    url: ctx.baseUrl.replace(/\/+$/, "") + "/api/v1/video/generation",
    method: "POST",
    headers: { Authorization: "Bearer " + ctx.apiKey, "Content-Type": "application/json" },
    body: ctx.requestBody,
  };
}

function taskData(body) {
  if (!body || (body.code !== 0 && body.code !== 200) || !body.data) return null;
  const id = body.data.task_id;
  if (typeof id !== "string" || !/^[A-Za-z0-9_-][A-Za-z0-9._:-]*$/.test(id)) return null;
  return body.data;
}

export function parseSubmitResponse(_ctx, response) {
  const data = taskData(response.body);
  if (!data) throw new Error("Video submission did not return a valid task ID");
  return { taskId: data.task_id, taskData: { request_id: response.body.request_id || "" } };
}

export function buildQueryRequest(ctx) {
  return {
    url: ctx.baseUrl.replace(/\/+$/, "") + "/api/v1/task/" + encodeURIComponent(ctx.taskId),
    method: "GET",
    headers: { Authorization: "Bearer " + ctx.apiKey },
  };
}

function videoURL(body) {
  const urls = body && body.data && body.data.urls;
  const url = Array.isArray(urls) && urls[0];
  return typeof url === "string" && /^https:\/\/\S+$/i.test(url) ? url : "";
}

function billedSeconds(ctx, data) {
  const seconds = data.usage && data.usage.seconds;
  const maxSeconds = happyWan.includes(ctx.upstreamModel || ctx.model) ? 45 : 30;
  return Number.isFinite(seconds) && seconds > 0 && seconds <= maxSeconds ? seconds : 0;
}

export function parseTaskResult(ctx, body) {
  const data = taskData(body);
  if (!data || data.task_id !== ctx.taskId) return { status: "UNKNOWN" };
  const status = String(data.task_status || "").toLowerCase();
  if (["pending", "submitted", "queued", "waiting"].includes(status)) return { status: "QUEUED" };
  if (["running", "processing", "in_progress"].includes(status)) return { status: "IN_PROGRESS" };
  if (["failed", "failure", "expired", "cancelled", "canceled"].includes(status)) {
    return { status: "FAILURE", reason: "Video generation " + status };
  }
  const url = videoURL(body);
  if (!["success", "succeeded", "completed"].includes(status) || !url) return { status: "UNKNOWN" };
  // A missing final duration must not settle an automatic task at its maximum estimate.
  if (!billedSeconds(ctx, data)) return { status: "UNKNOWN" };
  return { status: "SUCCESS", progress: "100%", url: url };
}

export function listArtifacts(task) {
  if (task.status !== "SUCCESS" || !videoURL(task.data)) return [];
  return [{ key: "video", type: "video" }];
}

export function buildContentRequest(ctx) {
  const url = videoURL(ctx.data);
  if (!url || ctx.artifactKey !== "video") throw new Error("artifact_not_found");
  return { url: url, method: ctx.clientRequest.method, credentialless: true };
}

export function extractUsage(ctx) {
  if (ctx.usagePurpose === "billing_ratios") return null;
  const body = ctx.requestBody;
  const maxSeconds = body.model === advanced ? 30 : 15;
  const seconds = body.duration === -1 ? maxSeconds : body.duration;
  const video = body.content.some(function (item) { return item.type === "video_url"; });
  return { seconds: seconds, resolution: body.resolution, video_input: video ? "video" : "none" };
}

export function extractUsageOnComplete(ctx, result, body) {
  if (result.status !== "SUCCESS") return {};
  const seconds = billedSeconds(ctx, body.data);
  return seconds ? { seconds: seconds } : {};
}
