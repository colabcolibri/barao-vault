use chrono::{NaiveDate, Utc};
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, HashSet};

pub const UNTAGGED_KEY: &str = "__untagged__";

pub const ASSET_KINDS: &[&str] = &[
    "vps", "domain", "database", "cloud", "saas", "api", "other",
];
pub const ENVIRONMENTS: &[&str] = &["prod", "staging", "dev", "personal"];
pub const CURRENCIES: &[&str] = &["BRL", "USD", "EUR"];
pub const BILLING_CYCLES: &[&str] = &["monthly", "yearly", "one_time", "free"];
pub const VAULT_CATEGORIES: &[&str] = &[
    "system_login",
    "vps_ssh",
    "database",
    "api_token",
    "env_bundle",
    "panel",
    "license",
    "other",
];

pub fn now_iso() -> String {
    Utc::now().to_rfc3339()
}

pub fn normalize_tags(raw: Vec<String>) -> Vec<String> {
    let mut seen = HashSet::new();
    let mut out = Vec::new();
    for item in raw {
        let cleaned = item.trim().trim_start_matches('#').trim();
        if cleaned.is_empty() {
            continue;
        }
        let lower = cleaned.to_lowercase();
        if seen.insert(lower) {
            out.push(cleaned.to_string());
        }
    }
    out
}

pub fn dedup_names(raw: Vec<String>) -> Vec<String> {
    let mut seen = HashSet::new();
    let mut out = Vec::new();
    for item in raw {
        let cleaned = item.trim();
        if cleaned.is_empty() {
            continue;
        }
        let lower = cleaned.to_lowercase();
        if seen.insert(lower) {
            out.push(cleaned.to_string());
        }
    }
    out
}

pub fn clean_redundant_group(group: &str, organization: &str, provider: &str) -> String {
    let g = group.trim();
    if g.is_empty() {
        return String::new();
    }
    let org = organization.trim();
    let prov = provider.trim();
    if (!org.is_empty() && g.eq_ignore_ascii_case(org))
        || (!prov.is_empty() && g.eq_ignore_ascii_case(prov))
        || g.eq_ignore_ascii_case("Colibri")
        || g.eq_ignore_ascii_case("Phomenta")
        || g.eq_ignore_ascii_case("Pessoal")
    {
        return String::new();
    }
    if !org.is_empty() && g.len() > org.len() + 1 {
        let suffix = format!(" {}", org.to_lowercase());
        if g.to_lowercase().ends_with(&suffix) {
            let stripped = g[..g.len() - suffix.len()].trim();
            if !stripped.is_empty() {
                return stripped.to_string();
            }
        }
    }
    g.to_string()
}

pub fn slugify_id(raw: &str, fallback_prefix: &str) -> String {
    let slug: String = raw
        .trim()
        .to_lowercase()
        .chars()
        .map(|c| if c.is_ascii_alphanumeric() { c } else { '-' })
        .collect();
    let collapsed: String = slug
        .split('-')
        .filter(|s| !s.is_empty())
        .collect::<Vec<_>>()
        .join("-");
    if collapsed.is_empty() {
        format!("{fallback_prefix}-{}", &uuid::Uuid::new_v4().to_string()[..8])
    } else {
        collapsed
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppSettings {
    #[serde(default = "default_usd_to_brl")]
    pub usd_to_brl: f64,
    #[serde(default = "default_eur_to_brl")]
    pub eur_to_brl: f64,
    #[serde(default = "default_preferred_terminal")]
    pub preferred_terminal: String,
    #[serde(default = "default_renewal_alert_days")]
    pub renewal_alert_days: i64,
    #[serde(default = "default_organizations")]
    pub organizations: Vec<String>,
    #[serde(default)]
    pub providers: Vec<String>,
}

fn default_usd_to_brl() -> f64 {
    5.80
}
fn default_eur_to_brl() -> f64 {
    6.25
}
fn default_preferred_terminal() -> String {
    "Terminal".to_string()
}
fn default_renewal_alert_days() -> i64 {
    30
}
pub fn default_organizations() -> Vec<String> {
    vec![
        "Colibri".to_string(),
        "Phomenta".to_string(),
        "Pessoal".to_string(),
    ]
}

impl Default for AppSettings {
    fn default() -> Self {
        Self {
            usd_to_brl: default_usd_to_brl(),
            eur_to_brl: default_eur_to_brl(),
            preferred_terminal: default_preferred_terminal(),
            renewal_alert_days: default_renewal_alert_days(),
            organizations: default_organizations(),
            providers: Vec::new(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct InfraAsset {
    pub id: String,
    pub name: String,
    #[serde(default = "default_asset_kind")]
    pub kind: String,
    #[serde(default = "default_organization")]
    pub organization: String,
    #[serde(default)]
    pub provider: String,
    #[serde(default = "default_environment")]
    pub environment: String,
    #[serde(default)]
    pub group: String,
    #[serde(default)]
    pub tags: Vec<String>,
    #[serde(default)]
    pub host: String,
    #[serde(default = "default_ssh_port")]
    pub ssh_port: u16,
    #[serde(default)]
    pub ssh_user: String,
    #[serde(default)]
    pub ssh_key_path: String,
    #[serde(default)]
    pub panel_url: String,
    #[serde(default)]
    pub region: String,
    #[serde(default)]
    pub specs: String,
    #[serde(default)]
    pub cost_amount: f64,
    #[serde(default = "default_currency")]
    pub cost_currency: String,
    #[serde(default = "default_billing_cycle")]
    pub billing_cycle: String,
    #[serde(default)]
    pub next_renewal: String,
    #[serde(default)]
    pub notes: String,
    #[serde(default = "now_iso")]
    pub created_at: String,
    #[serde(default = "now_iso")]
    pub updated_at: String,
}

fn default_asset_kind() -> String {
    "vps".to_string()
}
fn default_organization() -> String {
    "Colibri".to_string()
}
fn default_environment() -> String {
    "prod".to_string()
}
fn default_ssh_port() -> u16 {
    22
}
fn default_currency() -> String {
    "BRL".to_string()
}
fn default_billing_cycle() -> String {
    "monthly".to_string()
}

impl InfraAsset {
    pub fn monthly_cost_in_brl(&self, settings: &AppSettings) -> f64 {
        if self.cost_amount <= 0.0 || self.billing_cycle == "free" || self.billing_cycle == "one_time"
        {
            return 0.0;
        }
        let rate = match self.cost_currency.to_uppercase().as_str() {
            "USD" => settings.usd_to_brl,
            "EUR" => settings.eur_to_brl,
            _ => 1.0,
        };
        let base_brl = self.cost_amount * rate;
        match self.billing_cycle.as_str() {
            "yearly" => base_brl / 12.0,
            _ => base_brl,
        }
    }

    pub fn ssh_command(&self) -> Option<String> {
        let host = self.host.trim();
        if host.is_empty() {
            return None;
        }
        let mut parts = vec!["ssh".to_string()];
        if !self.ssh_key_path.trim().is_empty() {
            parts.push("-i".to_string());
            parts.push(self.ssh_key_path.trim().to_string());
        }
        if self.ssh_port > 0 && self.ssh_port != 22 {
            parts.push("-p".to_string());
            parts.push(self.ssh_port.to_string());
        }
        let target = if self.ssh_user.trim().is_empty() {
            host.to_string()
        } else {
            format!("{}@{}", self.ssh_user.trim(), host)
        };
        parts.push(target);
        Some(parts.join(" "))
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct InventoryData {
    #[serde(default)]
    pub settings: AppSettings,
    #[serde(default)]
    pub assets: Vec<InfraAsset>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CostBucket {
    pub label: String,
    pub monthly_brl: f64,
    pub annual_brl: f64,
    pub count: usize,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RenewalAlert {
    pub asset_id: String,
    pub asset_name: String,
    pub kind: String,
    pub provider: String,
    pub next_renewal: String,
    pub days_remaining: i64,
    pub cost_amount: f64,
    pub cost_currency: String,
    pub billing_cycle: String,
    pub urgency: String, // "overdue" | "urgent" | "upcoming"
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CostsSummary {
    pub monthly_total_brl: f64,
    pub annual_total_brl: f64,
    pub paid_assets_count: usize,
    pub total_assets_count: usize,
    pub by_currency_monthly: BTreeMap<String, f64>,
    pub by_organization: Vec<CostBucket>,
    pub by_group: Vec<CostBucket>,
    pub by_kind: Vec<CostBucket>,
    pub by_provider: Vec<CostBucket>,
    pub upcoming_renewals: Vec<RenewalAlert>,
    pub exchange_rates: AppSettings,
}

pub fn round_cents(v: f64) -> f64 {
    (v * 100.0).round() / 100.0
}

pub fn compute_costs_summary(assets: &[InfraAsset], settings: &AppSettings) -> CostsSummary {
    let mut monthly_total_brl = 0.0;
    let mut paid_assets_count = 0usize;
    let mut by_currency: BTreeMap<String, f64> = BTreeMap::new();
    let mut org_map: BTreeMap<String, (f64, usize)> = BTreeMap::new();
    let mut group_map: BTreeMap<String, (f64, usize)> = BTreeMap::new();
    let mut kind_map: BTreeMap<String, (f64, usize)> = BTreeMap::new();
    let mut provider_map: BTreeMap<String, (f64, usize)> = BTreeMap::new();
    let mut upcoming_renewals = Vec::new();

    let today = Utc::now().date_naive();

    for a in assets {
        let monthly_brl = a.monthly_cost_in_brl(settings);
        if monthly_brl > 0.0 {
            paid_assets_count += 1;
            monthly_total_brl += monthly_brl;

            let cur = a.cost_currency.trim().to_uppercase();
            let cur_key = if cur.is_empty() { "BRL".to_string() } else { cur };
            let raw_monthly = if a.billing_cycle == "yearly" {
                a.cost_amount / 12.0
            } else {
                a.cost_amount
            };
            *by_currency.entry(cur_key).or_insert(0.0) += raw_monthly;
        }

        let org_label = if a.organization.trim().is_empty() {
            "Colibri".to_string()
        } else {
            a.organization.trim().to_string()
        };
        let oe = org_map.entry(org_label).or_insert((0.0, 0));
        oe.0 += monthly_brl;
        oe.1 += 1;

        let group_label = if a.group.trim().is_empty() {
            "Sem Projeto".to_string()
        } else {
            a.group.trim().to_string()
        };
        let ge = group_map.entry(group_label).or_insert((0.0, 0));
        ge.0 += monthly_brl;
        ge.1 += 1;

        let kind_label = if a.kind.trim().is_empty() {
            "other".to_string()
        } else {
            a.kind.trim().to_string()
        };
        let ke = kind_map.entry(kind_label).or_insert((0.0, 0));
        ke.0 += monthly_brl;
        ke.1 += 1;

        let prov_label = if a.provider.trim().is_empty() {
            "Outro".to_string()
        } else {
            a.provider.trim().to_string()
        };
        let pe = provider_map.entry(prov_label).or_insert((0.0, 0));
        pe.0 += monthly_brl;
        pe.1 += 1;

        if !a.next_renewal.trim().is_empty() {
            if let Ok(date) = NaiveDate::parse_from_str(a.next_renewal.trim(), "%Y-%m-%d") {
                let days = (date - today).num_days();
                if days <= settings.renewal_alert_days.max(7) {
                    let urgency = if days < 0 {
                        "overdue"
                    } else if days <= 7 {
                        "urgent"
                    } else {
                        "upcoming"
                    };
                    upcoming_renewals.push(RenewalAlert {
                        asset_id: a.id.clone(),
                        asset_name: a.name.clone(),
                        kind: a.kind.clone(),
                        provider: a.provider.clone(),
                        next_renewal: a.next_renewal.trim().to_string(),
                        days_remaining: days,
                        cost_amount: a.cost_amount,
                        cost_currency: a.cost_currency.clone(),
                        billing_cycle: a.billing_cycle.clone(),
                        urgency: urgency.to_string(),
                    });
                }
            }
        }
    }

    for val in by_currency.values_mut() {
        *val = round_cents(*val);
    }

    let to_buckets = |m: BTreeMap<String, (f64, usize)>| -> Vec<CostBucket> {
        let mut list: Vec<CostBucket> = m
            .into_iter()
            .map(|(label, (monthly, count))| CostBucket {
                label,
                monthly_brl: round_cents(monthly),
                annual_brl: round_cents(monthly * 12.0),
                count,
            })
            .collect();
        list.sort_by(|a, b| {
            b.monthly_brl
                .partial_cmp(&a.monthly_brl)
                .unwrap_or(std::cmp::Ordering::Equal)
                .then_with(|| a.label.cmp(&b.label))
        });
        list
    };

    upcoming_renewals.sort_by_key(|r| r.days_remaining);

    CostsSummary {
        monthly_total_brl: round_cents(monthly_total_brl),
        annual_total_brl: round_cents(monthly_total_brl * 12.0),
        paid_assets_count,
        total_assets_count: assets.len(),
        by_currency_monthly: by_currency,
        by_organization: to_buckets(org_map),
        by_group: to_buckets(group_map),
        by_kind: to_buckets(kind_map),
        by_provider: to_buckets(provider_map),
        upcoming_renewals,
        exchange_rates: settings.clone(),
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VaultRecord {
    pub id: String,
    pub title: String,
    #[serde(default = "default_vault_category")]
    pub category: String,
    #[serde(default = "default_organization")]
    pub organization: String,
    #[serde(default)]
    pub system_name: String,
    #[serde(default)]
    pub username: String,
    #[serde(default)]
    pub url: String,
    #[serde(default)]
    pub group: String,
    #[serde(default)]
    pub tags: Vec<String>,
    #[serde(default)]
    pub linked_asset_id: Option<String>,
    #[serde(default)]
    pub secret: String,
    #[serde(default)]
    pub extra_secret: String,
    #[serde(default)]
    pub notes_label: String,
    #[serde(default = "now_iso")]
    pub created_at: String,
    #[serde(default = "now_iso")]
    pub updated_at: String,
}

fn default_vault_category() -> String {
    "system_login".to_string()
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VaultItemMeta {
    pub id: String,
    pub title: String,
    pub category: String,
    pub organization: String,
    pub system_name: String,
    pub username: String,
    pub url: String,
    pub group: String,
    pub tags: Vec<String>,
    pub linked_asset_id: Option<String>,
    pub notes_label: String,
    pub has_secret: bool,
    pub has_extra_secret: bool,
    pub created_at: String,
    pub updated_at: String,
}

impl From<&VaultRecord> for VaultItemMeta {
    fn from(r: &VaultRecord) -> Self {
        Self {
            id: r.id.clone(),
            title: r.title.clone(),
            category: r.category.clone(),
            organization: if r.organization.trim().is_empty() {
                "Colibri".to_string()
            } else {
                r.organization.clone()
            },
            system_name: r.system_name.clone(),
            username: r.username.clone(),
            url: r.url.clone(),
            group: r.group.clone(),
            tags: r.tags.clone(),
            linked_asset_id: r.linked_asset_id.clone(),
            notes_label: r.notes_label.clone(),
            has_secret: !r.secret.is_empty(),
            has_extra_secret: !r.extra_secret.is_empty(),
            created_at: r.created_at.clone(),
            updated_at: r.updated_at.clone(),
        }
    }
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VaultStatus {
    pub initialized: bool,
    pub unlocked: bool,
    pub keychain_available: bool,
    pub keychain_saved: bool,
    pub os_store_label: String,
    pub items_count: usize,
    pub unlocked_at: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LocalSshKey {
    pub name: String,
    pub private_path: String,
    pub public_path: Option<String>,
    pub algorithm: String,
    pub bits: Option<u32>,
    pub fingerprint: String,
    pub comment: String,
    pub public_key: String,
    pub permissions_octal: String,
    pub permissions_secure: bool,
    pub loaded_in_agent: bool,
    pub used_by_config_hosts: Vec<String>,
    pub used_by_assets: Vec<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SshConfigHost {
    pub alias: String,
    pub host_name: String,
    pub user: String,
    pub port: u16,
    pub identity_file: String,
    pub already_imported: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ActiveSshConnection {
    pub pid: u32,
    pub process_name: String,
    pub command_line: String,
    pub target_host: String,
    pub remote_endpoint: String,
    pub tunnels: Vec<String>,
    pub kind: String,
    pub matched_asset_id: Option<String>,
    pub matched_asset_name: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct HostPingResult {
    pub asset_id: String,
    pub host: String,
    pub port: u16,
    pub online: bool,
    pub latency_ms: Option<u64>,
    pub ssh_banner: Option<String>,
    pub auth_status: String, // "untested" | "ssh_auth_ok" | "ssh_auth_failed" | "web_ok" | "offline"
    pub remote_info: Option<String>,
    pub checked_at: String,
    pub error: Option<String>,
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn computes_multi_currency_costs_and_ssh_commands() {
        let settings = AppSettings {
            usd_to_brl: 5.50,
            eur_to_brl: 6.00,
            ..Default::default()
        };
        let vps = InfraAsset {
            id: "vps-prod".into(),
            name: "VPS Hetzner Prod".into(),
            kind: "vps".into(),
            organization: "Colibri".into(),
            provider: "Hetzner".into(),
            environment: "prod".into(),
            group: "Colibri".into(),
            tags: normalize_tags(vec!["#Infra".into(), "infra".into(), "docker".into()]),
            host: "203.0.113.42".into(),
            ssh_port: 2222,
            ssh_user: "deploy".into(),
            ssh_key_path: "~/.ssh/id_ed25519".into(),
            panel_url: "https://console.hetzner.cloud".into(),
            region: "fsn1".into(),
            specs: "4 vCPU 8GB".into(),
            cost_amount: 10.0,
            cost_currency: "EUR".into(),
            billing_cycle: "monthly".into(),
            next_renewal: "2027-01-10".into(),
            notes: "".into(),
            created_at: now_iso(),
            updated_at: now_iso(),
        };
        let domain = InfraAsset {
            id: "dom-main".into(),
            name: "Dominio Principal".into(),
            kind: "domain".into(),
            organization: "Colibri".into(),
            provider: "Cloudflare".into(),
            environment: "prod".into(),
            group: "Colibri".into(),
            tags: vec![],
            host: "".into(),
            ssh_port: 22,
            ssh_user: "".into(),
            ssh_key_path: "".into(),
            panel_url: "".into(),
            region: "".into(),
            specs: "".into(),
            cost_amount: 12.0,
            cost_currency: "USD".into(),
            billing_cycle: "yearly".into(),
            next_renewal: "".into(),
            notes: "".into(),
            created_at: now_iso(),
            updated_at: now_iso(),
        };

        assert_eq!(vps.tags, vec!["Infra".to_string(), "docker".to_string()]);
        assert_eq!(
            vps.ssh_command().as_deref(),
            Some("ssh -i ~/.ssh/id_ed25519 -p 2222 deploy@203.0.113.42")
        );

        let summary = compute_costs_summary(&[vps, domain], &settings);
        // 10 EUR * 6.00 = 60.00 BRL/mo + (12 USD / 12) * 5.50 = 5.50 BRL/mo => 65.50 BRL/mo
        assert_eq!(summary.monthly_total_brl, 65.5);
        assert_eq!(summary.annual_total_brl, 786.0);
        assert_eq!(summary.paid_assets_count, 2);
    }
}
