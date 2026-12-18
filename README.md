# Maker ID Managed Groups

A Discourse theme component that marks groups whose membership is synced from Maker ID (SCIM). On the groups page the "Closed" or "Join" label is replaced with a sync icon and "Managed by Maker ID". The same badge shows under the group name on the group's own page.

## How it finds managed groups

1. **Everyone:** it reads `GET /scim-managed-groups.json`, added to the discourse-scim plugin in southlondonmakerspace/discourse-scim#5. The list only contains groups the viewer can already see.
2. **Admins, fallback:** if that endpoint is missing, it checks each group's `associated_group_ids` against the SCIM entries in `/associated_groups.json`. This takes one request per group on the page, and members see no badge until the plugin endpoint is deployed.

## Settings

* `label_text`: badge text, default "Managed by Maker ID".
* `tooltip_text`: hover text.
* `show_on_group_page`: also show the badge on the group's own page.

## Install

Admin, Customize, Themes, Install, From a git repository, then add the component to your theme.
