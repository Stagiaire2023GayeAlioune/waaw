using System;
using System.Collections.Generic;
using System.Data.SqlClient;
using System.Linq;
using System.Text;
using System.Web;
using System.Web.Mvc;
using System.Web.Optimization;
using System.Web.Routing;

namespace waaw
{
    public class MvcApplication : System.Web.HttpApplication
    {
        /// <summary>
        /// Force UTF-8 pour toute réponse afin d'éviter les caractères corrompus (FR/AR).
        /// </summary>
        protected void Application_BeginRequest(object sender, EventArgs e)
        {
            var response = Response;
            if (response == null) return;
            response.ContentEncoding = Encoding.UTF8;
            response.Charset = "utf-8";
        }

        protected void Application_Start()
        {
            AreaRegistration.RegisterAllAreas();
            FilterConfig.RegisterGlobalFilters(GlobalFilters.Filters);
            RouteConfig.RegisterRoutes(RouteTable.Routes);
            BundleConfig.RegisterBundles(BundleTable.Bundles);
        }
        /*protected void Application_BeginRequest()
        {
            var req = HttpContext.Current.Request;
            var res = HttpContext.Current.Response;

            string host = req.Url.Host.ToLowerInvariant(); // ex: boutiquemars.lvh.me
            int port = req.Url.Port;
            string scheme = req.Url.Scheme;

            // --- Config ---
            string prodDomain = "waaw.ae";
            string localDomain = "lvh.me"; // ou localtest.me
            bool isLocal = host.EndsWith("." + localDomain) || host == localDomain;

            string baseDomain = isLocal ? localDomain : prodDomain;

            // Si domaine principal => pas de redirection
            if (host == baseDomain || host == "www." + baseDomain) return;

            // Extraire sous-domaine
            string sub = GetSubDomain(host, baseDomain);
            if (string.IsNullOrWhiteSpace(sub)) return;

            // Eviter boucle
            string path = (req.Url.AbsolutePath ?? "").ToLowerInvariant();
            if (path.StartsWith("/home/shop")) return;

            // Chercher ShopId
            long? shopId = GetShopIdBySubdomain(sub);
            if (shopId == null) return;

            // Construire URL cible
            string authority = isLocal ? $"{baseDomain}:{port}" : baseDomain;
            string target = $"{scheme}://{authority}/Home/shop/{shopId.Value}";

            res.Redirect(target, true); // 302
        }

        private string GetSubDomain(string host, string baseDomain)
        {
            string suffix = "." + baseDomain;
            if (!host.EndsWith(suffix)) return null;

            string sub = host.Substring(0, host.Length - suffix.Length);
            if (string.IsNullOrWhiteSpace(sub) || sub == "www") return null;
            if (sub.Contains(".")) return null;

            return sub;
        }


        private long? GetShopIdBySubdomain(string subdomain)
        {
            // Tu as dit: string connectionString = waaw.Properties.Resources.ConnectionString;
            string cs = waaw.Properties.Resources.ConnectionString;

            using (var conn = new SqlConnection(cs))
            using (var cmd = conn.CreateCommand())
            {
                cmd.CommandText = @"
                SELECT TOP 1 ShopId
                FROM ShopSubdomains
                WHERE Subdomain = @sub";
                cmd.Parameters.AddWithValue("@sub", subdomain);

                conn.Open();
                var result = cmd.ExecuteScalar();
                if (result == null || result == DBNull.Value) return null;

                return Convert.ToInt32(result);
            }
        }*/
    }
}
