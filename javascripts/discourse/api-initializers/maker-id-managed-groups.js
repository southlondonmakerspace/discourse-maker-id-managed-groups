import { ajax } from "discourse/lib/ajax";
import { apiInitializer } from "discourse/lib/api";

const ICON =
  '<svg class="maker-id-managed__icon" viewBox="0 0 512 512" width="1em" height="1em" aria-hidden="true" focusable="false">' +
  '<path fill="currentColor" d="M256 80c-47 0-90 19-121 50l-23-23c-5-5-14-1-14 6v85c0 5 4 9 9 9h85c7 0 11-9 6-14l-30-30c21-21 49-33 88-33 56 0 104 36 121 87l47-13C417 132 342 80 256 80zm146 217c-21 21-49 33-88 33-56 0-104-36-121-87l-47 13c20 70 95 122 168 122 47 0 90-19 121-50l23 23c5 5 14 1 14-6v-85c0-5-4-9-9-9h-85c-7 0-11 9-6 14l30 30z"/></svg>';

export default apiInitializer((api) => {
  // Source 1 (everyone): names from the discourse-scim plugin endpoint, which already
  // respects group visibility. Source 2 (admins only, used when the endpoint is missing):
  // work it out from Discourse's own associated group data.
  let names = new Set();
  let lastFetch = 0;
  let endpointMissing = false;
  let scimIds = null;
  const adminChecked = new Set();
  const adminFailures = new Map();
  let scanning = false;

  const refresh = async () => {
    if (endpointMissing || Date.now() - lastFetch < 60000) {
      return;
    }
    lastFetch = Date.now();
    try {
      const result = await ajax("/scim-managed-groups.json");
      names = new Set((result.groups || []).map((n) => n.toLowerCase()));
      decorate();
    } catch {
      endpointMissing = true;
    }
  };

  const adminScan = async () => {
    const user = api.getCurrentUser();
    if (!endpointMissing || !user?.admin || scanning) {
      return;
    }

    const wanted = new Set(
      [...document.querySelectorAll(".group-box[data-group-name]")].map(
        (box) => box.dataset.groupName
      )
    );
    const onGroupPage = window.location.pathname.match(/^\/g\/([^/]+)/);
    if (onGroupPage) {
      wanted.add(decodeURIComponent(onGroupPage[1]));
    }
    const todo = [...wanted].filter((n) => !adminChecked.has(n.toLowerCase()));
    if (!todo.length) {
      return;
    }

    scanning = true;
    try {
      if (!scimIds) {
        const list = await ajax("/associated_groups.json");
        scimIds = new Set(
          (list.associated_groups || [])
            .filter((g) => g.provider_name === "scim")
            .map((g) => g.id)
        );
      }

      const queue = [...todo];
      const worker = async () => {
        while (queue.length) {
          const name = queue.shift();
          try {
            const detail = await ajax(`/g/${encodeURIComponent(name)}.json`);
            const linked = detail.group?.associated_group_ids || [];
            if (linked.some((id) => scimIds.has(id))) {
              names.add(name.toLowerCase());
            }
            adminChecked.add(name.toLowerCase());
          } catch {
            const tries = (adminFailures.get(name) || 0) + 1;
            adminFailures.set(name, tries);
            if (tries >= 3) {
              adminChecked.add(name.toLowerCase());
            }
          }
        }
      };
      await Promise.all([worker(), worker()]);
    } catch {
      // No admin data available: show nothing.
    } finally {
      scanning = false;
    }
    decorate();
  };

  const makeBadge = (extraClass) => {
    const badge = document.createElement("span");
    badge.className = `maker-id-managed ${extraClass}`;
    badge.title = settings.tooltip_text;
    badge.innerHTML = ICON;
    const label = document.createElement("span");
    label.className = "maker-id-managed__label";
    label.textContent = settings.label_text;
    badge.appendChild(label);
    return badge;
  };

  const decorate = () => {
    adminScan();
    if (!names.size) {
      return;
    }

    // Groups index: replace the Closed / Join label on each card.
    document.querySelectorAll(".group-box[data-group-name]").forEach((box) => {
      const isManaged = names.has(box.dataset.groupName.toLowerCase());
      const holder = box.querySelector(".group-membership");
      if (!holder) {
        return;
      }
      const existing = holder.querySelector(":scope > .maker-id-managed");
      if (isManaged && !existing) {
        holder.prepend(makeBadge("maker-id-managed--card"));
      } else if (!isManaged && existing) {
        existing.remove();
      }
    });

    // Group page: badge beside the group name.
    if (settings.show_on_group_page) {
      const match = window.location.pathname.match(/^\/g\/([^/]+)/);
      const info = document.querySelector(
        ".group-info-details .group-info-mention-name, .group-info-details .group-info-name"
      );
      if (match && info && !document.querySelector(".group-box")) {
        const isManaged = names.has(decodeURIComponent(match[1]).toLowerCase());
        const existing = info.parentElement.querySelector(
          ":scope > .maker-id-managed--page"
        );
        if (isManaged && !existing) {
          info.insertAdjacentElement(
            "afterend",
            makeBadge("maker-id-managed--page")
          );
        } else if (!isManaged && existing) {
          existing.remove();
        }
      }
    }
  };

  let queued = false;
  const schedule = () => {
    if (queued) {
      return;
    }
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      decorate();
    });
  };

  api.onPageChange(() => {
    refresh();
    schedule();
  });
  refresh();
  new MutationObserver(schedule).observe(document.body, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ["data-group-name"],
  });
});
