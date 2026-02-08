import type { OpenClawPluginApi } from "openclaw/plugin-sdk";
import { emptyPluginConfigSchema } from "openclaw/plugin-sdk";
import { wecomPlugin } from "./src/channel.js";
import { setWecomRuntime } from "./src/runtime.js";
import { registerWecomWebhook } from "./src/monitor.js";
import { resolveWecomConfig } from "./src/accounts.js";
import { createTunnelService } from "./src/tunnel/index.js";

export { wecomPlugin } from "./src/channel.js";
export { sendWecomText, sendWecomImage, sendWecomVideo, sendWecomFile } from "./src/send.js";
export { uploadWecomMedia, downloadWecomMedia, fetchMediaFromUrl } from "./src/media.js";
export { markdownToWecomText, splitWecomText } from "./src/text.js";

const plugin = {
  id: "wecom",
  name: "WeCom",
  description: "WeCom (企业微信) channel plugin for internal apps",
  configSchema: emptyPluginConfigSchema(),
  register(api: OpenClawPluginApi) {
    setWecomRuntime(api.runtime);

    // 初始化并检查配置
    const cfg = resolveWecomConfig(api.config);
    if (cfg) {
      api.logger?.info?.(`wecom: config loaded (corpId=${cfg.config.corpId?.slice(0, 8)}...)`);
    } else {
      api.logger?.warn?.("wecom: no configuration found (check channels.wecom in config)");
    }

    // 注册渠道
    api.registerChannel({ plugin: wecomPlugin });

    // 注册 webhook 回调路由
    registerWecomWebhook(api);

    // 注册 Cloudflare Tunnel 后台服务（如果配置了 tunnel.enabled）
    const tunnelService = createTunnelService(api);
    if (tunnelService) {
      api.registerService(tunnelService);
      api.logger?.info?.("wecom: tunnel service registered");
    }
  },
};

export default plugin;
