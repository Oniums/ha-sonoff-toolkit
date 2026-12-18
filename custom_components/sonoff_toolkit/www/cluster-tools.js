import { awaitResponse } from "./zigbee.js";
import {
  el,
  button,
  field,
  select,
  title,
  muted,
  hex,
} from "./management-ui.js";
const path = "zha/devices/clusters";
function integer(text) {
  if (!/^(?:-?\d+|0x[\da-f]+)$/i.test(text.trim())) return null;
  const n = Number(text.trim());
  return Number.isSafeInteger(n) ? n : null;
}
function textInput(id, placeholder = "") {
  const node = el("input");
  node.id = id;
  node.placeholder = placeholder;
  node.autocomplete = "off";
  node.spellcheck = false;
  return node;
}
function commandField(spec, index, t) {
  const id = "arg-" + index;
  let node;
  if (spec.type === "select" || spec.type === "boolean") {
    const opts =
      spec.type === "boolean"
        ? [
            ["1", "True"],
            ["0", "False"],
          ]
        : spec.options.map((pair) =>
            Array.isArray(pair) ? pair : [pair, pair],
          );
    node = select(id, [["", t("请选择", "Choose")], ...opts]);
  } else {
    const limits = [spec.valueMin, spec.valueMax].filter((x) => x != null);
    node = textInput(id, limits.length ? limits.join(" – ") : spec.type);
  }
  node.required = !!spec.required;
  return {
    label: field(spec.name + (spec.required ? " *" : ""), node),
    get() {
      if (!node.value.trim() && !spec.required) return undefined;
      if (!node.reportValidity())
        throw Error(t("请检查参数。", "Check parameters."));
      if (spec.type === "integer" || spec.type === "float") {
        const n =
          spec.type === "integer" ? integer(node.value) : Number(node.value);
        if (
          !node.value.trim() ||
          !Number.isFinite(n) ||
          (spec.valueMin != null && n < spec.valueMin) ||
          (spec.valueMax != null && n > spec.valueMax)
        )
          throw Error(
            `${spec.name} · ` +
              t("数值超出范围或格式错误。", "Check number and range."),
          );
        return n;
      }
      if (spec.type === "boolean") return node.value === "1";
      return node.value;
    },
  };
}
async function clusters(m, run) {
  const { h, ieee, t, content } = m;
  const all = await awaitResponse(h.callWS({ type: path, ieee }));
  m.assert(run);
  const rows = all.filter(
    (r) =>
      Number.isInteger(r.endpoint_id) &&
      r.endpoint_id > 0 &&
      r.endpoint_id <= 240 &&
      Number.isInteger(r.id) &&
      r.id >= 0 &&
      r.id <= 65535 &&
      ["in", "out"].includes(r.type),
  );
  if (!rows.length) {
    content.replaceChildren(
      muted(t("ZHA 未提供可用集群。", "No clusters exposed by ZHA.")),
    );
    return;
  }
  const label = (r) =>
    `EP ${r.endpoint_id} · ${r.name} · ${hex(r.id)} · ${r.type}`;
  const cluster = select(
    "cluster",
    rows.map((r, i) => [i, label(r)]),
  );
  cluster.selectedIndex = Math.max(
    0,
    rows.findIndex((r) => r.type === "in" && r.id === 0),
  );
  const mode = select("mode", [
    ["attributes", t("属性", "Attributes")],
    ["commands", t("命令", "Commands")],
  ]);
  const manufacturer = textInput(
    "manufacturer",
    t("自动，或输入十进制 / 0x…", "Automatic, decimal or 0x…"),
  );
  const panel = el("fieldset");
  content.replaceChildren(
    el(
      "div",
      "cols",
      field(t("端点与集群", "Endpoint and cluster"), cluster),
      field(t("操作类型", "Mode"), mode),
    ),
    panel,
  );
  let seq = 0;
  async function load() {
    const id = ++seq;
    const r = rows[cluster.selectedIndex],
      commands = mode.value === "commands";
    const target = {
      ieee,
      endpoint_id: r.endpoint_id,
      cluster_id: r.id,
      cluster_type: r.type,
    };
    const current = () => m.valid() && run === m.run && seq === id;
    panel.replaceChildren(muted(t("正在读取定义…", "Loading definitions…")));
    manufacturer.value = "";
    m.tell("");
    try {
      m.assert(run);
      const definitions = await awaitResponse(
        h.callWS({
          type: `${path}/${mode.value}`,
          ...target,
        }),
      );
      const list = definitions.filter(
        (item) =>
          Number.isInteger(item.id) &&
          item.id >= 0 &&
          (commands
            ? item.id <= 255 && ["server", "client"].includes(item.type)
            : item.id <= 65535),
      );
      if (!current()) return;
      if (!list.length) {
        panel.replaceChildren(
          muted(t("此集群没有对应定义。", "No definitions in this cluster.")),
        );
        return;
      }
      // Older backends and missing definitions must still allow reading.
      let writable = [];
      if (!commands) {
        const check = await h
          .callWS({
            type: "sonoff_toolkit/check_attribute",
            ...target,
          })
          .catch(() => null);
        if (!current()) return;
        if (Array.isArray(check?.writable)) writable = check.writable;
      }
      const describe = (a) =>
        `${a.name} · ${hex(a.id)}${commands ? ` · ${a.type}` : ""}`;
      const input = textInput(
        "filter",
        t("按名称或 ID 筛选", "Filter by name or ID"),
      );
      input.type = "search";
      const pick = select("item", []);
      const detail = el("div", "stack");
      const attr = t("属性", "Attribute"),
        cmd = t("命令", "Command");
      panel.replaceChildren(
        el(
          "div",
          "cols",
          field(t("筛选", "Filter"), input),
          field(commands ? cmd : attr, pick),
        ),
        field(
          t("制造商代码覆盖（可选）", "Manufacturer override (optional)"),
          manufacturer,
        ),
        detail,
      );
      function options() {
        const code = manufacturer.value.trim();
        if (!code) return target;
        const n = integer(code);
        if (n == null || n < 0 || n > 65535)
          throw Error(
            t(
              "制造商代码需在 0–65535 之间。",
              "Manufacturer code must be 0–65535.",
            ),
          );
        return { ...target, manufacturer: n };
      }
      let selection = 0;
      function render() {
        const revision = ++selection;
        const active = () => current() && selection === revision;
        detail.replaceChildren();
        m.tell("");
        if (pick.disabled || pick.value === "") return;
        const item = list[Number(pick.value)];
        const message = (data) =>
          [
            label(r),
            describe(item),
            `${t("制造商代码", "Manufacturer")} · ${data.manufacturer == null ? t("自动", "Auto") : hex(data.manufacturer)}`,
          ].join("\n");
        function guarded(action) {
          return async () => {
            if (!active()) return;
            try {
              await action();
            } catch (e) {
              if (active()) m.fail(run, e);
            }
          };
        }
        if (commands) {
          const fields = (item.schema || []).map((spec, i) => [
            spec.name,
            commandField(spec, i, t),
          ]);
          const caption = t("发送命令", "Send command");
          const warning = t(
            "命令可能立即改变设备状态、触发报警或恢复出厂设置。请核对含义后再发送。",
            "Commands can activate alarms, change state or reset a device. Verify the command first.",
          );
          detail.append(
            ...fields.map(([, f]) => f.label),
            muted(warning),
            button(
              caption,
              guarded(() => {
                const params = Object.fromEntries(
                  fields
                    .map(([k, f]) => [k, f.get()])
                    .filter(([, v]) => v !== undefined),
                );
                const data = {
                  ...options(),
                  command: item.id,
                  command_type: item.type,
                  params,
                };
                m.review(
                  run,
                  caption,
                  `${message(data)}\n${JSON.stringify(params)}\n${warning}`,
                  async () => {
                    await awaitResponse(
                      h.callService(
                        "zha",
                        "issue_zigbee_cluster_command",
                        data,
                      ),
                    );
                    return t(
                      "命令已提交，请核对设备响应。",
                      "Command submitted. Check the device response.",
                    );
                  },
                  /reset|factory/i.test(item.name),
                );
              }),
              "red",
              "send-command",
            ),
          );
          return;
        }
        const result = el("div", "result");
        result.id = "read-value";
        result.setAttribute("aria-live", "polite");
        const reset = () =>
          result.replaceChildren(muted(t("尚未读取设备", "Not read yet")));
        reset();
        const read = button(
          t("读取属性", "Read attribute"),
          guarded(async () => {
            const data = { ...options(), attribute: item.id };
            m.tell("");
            result.replaceChildren(
              muted(t("正在读取设备…", "Reading from device…")),
            );
            read.disabled = write.disabled = true;
            try {
              const value = await awaitResponse(
                h.callWS({
                  type: path + "/attributes/value",
                  ...data,
                }),
              );
              if (!active()) return;
              if (value == null || value === "None")
                throw Error(
                  t(
                    "没有返回属性值，请检查属性支持、制造商代码和设备唤醒状态。",
                    "No value. Check attribute support, manufacturer and device wake state.",
                  ),
                );
              result.replaceChildren(
                muted(
                  `${t("读取值", "Value")} · ${hex(item.id)} · ${new Date().toLocaleTimeString(t("zh-CN", "en"))}`,
                ),
                el("strong", "", value === "" ? '""' : String(value)),
              );
            } catch (e) {
              if (active()) reset();
              throw e;
            } finally {
              read.disabled = write.disabled = false;
            }
          }),
          "primary",
          "read",
        );
        const value = textInput("value", t("输入新值", "New value"));
        value.required = true;
        const format = select("format", [
          ["integer", t("整数 · 十进制或 0x", "Integer · decimal or 0x")],
          ["text", t("文本或枚举名", "Text or enum name")],
        ]);
        const write = button(
          t("写入属性", "Write attribute"),
          guarded(() => {
            if (!value.reportValidity()) return;
            const data = {
              ...options(),
              attribute: item.id,
              value:
                format.value === "integer" ? integer(value.value) : value.value,
            };
            if (data.value === null)
              throw Error(
                t(
                  "请输入有效整数或切换到文本。",
                  "Enter an integer or use text mode.",
                ),
              );
            m.review(
              run,
              write.textContent,
              `${message(data)}\n${t("新值", "New value")} · ${JSON.stringify(data.value)}\n${t("写入可能更改设备行为。", "Writing can change device behavior.")}`,
              async () => {
                const check = await awaitResponse(
                  h.callWS({
                    type: "sonoff_toolkit/check_attribute",
                    ...target,
                    attribute: data.attribute,
                    value: data.value,
                  }),
                );
                m.assert(run);
                if (!active() || check?.valid !== true)
                  throw Error(
                    t(
                      "未写入。请核对属性是否可写、数据类型和范围，或在 ZHA 中确认设备支持。",
                      "Nothing written. Check write access, type and range in ZHA.",
                    ),
                  );
                await awaitResponse(
                  h.callService("zha", "set_zigbee_cluster_attribute", data),
                );
                reset();
                value.value = "";
                return t(
                  "写入请求已提交。请点「读取属性」核对实际值。",
                  "Write submitted. Read the attribute again to verify its value.",
                );
              },
            );
          }),
          "red",
          "write",
        );
        detail.append(
          result,
          el(
            "div",
            "row",
            muted(
              t(
                "直接向设备请求。休眠设备请先唤醒。",
                "Reads the device directly. Wake sleeping devices first.",
              ),
            ),
            read,
          ),
          !writable.includes(item.id)
            ? muted(
                t(
                  "只读或不支持在卡片中写入。",
                  "Read-only or not editable here.",
                ),
              )
            : el(
                "details",
                "",
                el("summary", "", t("写入属性", "Write attribute")),
                el(
                  "div",
                  "stack",
                  muted(
                    t(
                      "列表来自 ZHA 定义，部分属性只读或设备不支持。",
                      "Definitions come from ZHA. Attributes may be read-only or unsupported.",
                    ),
                  ),
                  el(
                    "div",
                    "cols",
                    field(t("类型", "Type"), format),
                    field(t("新值", "New value"), value),
                  ),
                  el("div", "actions", write),
                ),
              ),
        );
      }
      function filter() {
        const term = input.value.trim().toLowerCase();
        const items = list
          .map((item, i) => [String(i), describe(item)])
          .filter(
            ([i, name]) =>
              name.toLowerCase().includes(term) || list[i].id === integer(term),
          );
        pick.replaceChildren(...items.map(([i, name]) => new Option(name, i)));
        pick.disabled = !items.length;
        if (!items.length)
          pick.add(new Option(t("无匹配项", "No matches"), ""));
        else if (commands) {
          pick.prepend(new Option(t("选择命令", "Choose a command"), ""));
          pick.value = "";
        } else if (r.id === 0 && !term && list.some((x) => x.id === 5))
          pick.value = String(list.findIndex((x) => x.id === 5));
        render();
      }
      input.oninput = filter;
      pick.onchange = render;
      manufacturer.oninput = render;
      filter();
    } catch (e) {
      if (current()) {
        panel.replaceChildren(button(t("重试", "Retry"), load));
        m.fail(run, e);
      }
    }
  }
  mode.onchange = cluster.onchange = load;
  await load();
}

export { clusters };
