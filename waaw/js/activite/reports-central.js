/**
 * Logique du container centralisé Rapports et Etats
 */
(function () {
    'use strict';

    var REPORT_CONFIGS = [
        { id: 'factures_restantes_achats', label: 'Achats — Factures restantes', api: '/CRUD/GetAchat', needsDates: true, dateParams: ['debut', 'fin'], filter: function (d) { return parseFloat(d.Montant_Restant) > 0; }, cols: ['OrderNumber', 'NomClient', 'FinalTotal', 'Montant_Restant', 'Montant_verse', 'OrderDateDetail'] },
        { id: 'factures_payees_achats', label: 'Achats — Factures payées', api: '/CRUD/GetAchat', needsDates: true, dateParams: ['debut', 'fin'], filter: function (d) { return parseFloat(d.Montant_Restant) === 0; }, cols: ['OrderNumber', 'NomClient', 'FinalTotal', 'OrderDateDetail'] },
        { id: 'ventes_reelles', label: 'Caisse — Ventes réelles', api: '/CRUD/VenteRegroupee', needsDates: true, dateParams: ['dateDebut', 'dateFin'], cols: ['dateFact', 'facture', 'nomClient', 'montantTotal', 'paiement', 'restant'] },
        { id: 'details_ventes_reelles', label: 'Caisse — Détails ventes réelles', api: '/CRUD/VenteRegroupeDetail', needsDates: true, dateParams: ['dateDebut', 'dateFin'], customRender: 'venteDetail' },
        { id: 'caisse_nette', label: 'Caisse — Caisse nette', api: '/CRUD/CaisseRegroupee', needsDates: true, dateParams: ['dateDebut', 'dateFin'], cols: ['Description', 'Montant'] },
        { id: 'marge_brute', label: 'Caisse — Marge brute', api: '/CRUD/BeneficeParFacture', needsDates: true, dateParams: ['dateDebut', 'dateFin'], cols: ['Facture', 'Date', 'Client', 'MontantTotal', 'Benefice'] },
        { id: 'liste_clients', label: 'Client — Liste des clients', api: '/CRUD/GetClient', needsDates: false, cols: ['nom', 'telephone', 'adresse', 'email'] },
        { id: 'etat_clients', label: 'Client — État des clients', api: '/CRUD/RapportClient', needsDates: false, isRapportClient: true },
        { id: 'histo_client_restantes', label: 'Client — Historique factures restantes', api: '/CRUD/GetVenteClientCible', needsDates: true, dateParams: ['debut', 'fin'], needsClientId: true, filter: function (d) { return parseFloat(d.Montant_Restant) > 0; }, cols: ['OrderNumber', 'FinalTotal', 'Montant_Restant', 'Montant_verse', 'OrderDateDetail'] },
        { id: 'histo_client_payees', label: 'Client — Historique factures payées', api: '/CRUD/GetVenteClientCible', needsDates: true, dateParams: ['debut', 'fin'], needsClientId: true, filter: function (d) { return parseFloat(d.Montant_Restant) === 0; }, cols: ['OrderNumber', 'FinalTotal', 'OrderDateDetail'] },
        { id: 'categories_depense', label: 'Dépenses — Catégories', api: '/CRUD/GetCategorie', needsDates: false, cols: ['libelle'] },
        { id: 'rapport_depenses', label: 'Dépenses — Rapport', api: '/CRUD/GetDepense', needsDates: true, dateParams: ['debut', 'fin'], needsCateg: true, cols: ['dateDep', 'nature', 'montant', 'categorie'] },
        { id: 'liste_fournisseurs', label: 'Fournisseur — Liste', api: '/CRUD/GetFournisseur', needsDates: false, cols: ['nom', 'telephone', 'adresse'] },
        { id: 'rapport_fournisseurs', label: 'Fournisseur — Rapport', api: '/CRUD/RapportFournisseur', needsDates: false, isRapportFournisseur: true },
        { id: 'inventaire', label: 'Inventaire — Gestion', api: '/CRUD/GetInventaireProduits', needsDates: false, params: { usePrixAchat: true, usePrixVente: false }, customRender: 'inventaire' },
        { id: 'categories_marchandises', label: 'Marchandise — Catégories', api: '/CRUD/GetCategorieproduit', needsDates: false, cols: ['libelle'] },
        { id: 'liste_marchandises', label: 'Marchandise — Liste', api: '/CRUD/Getproduit', needsDates: false, needsCateg: true, cols: ['NomMarch', 'PrixAchat', 'PrixVente', 'QteStock', 'reference'] },
        { id: 'meilleurs_vendeurs', label: 'Marchandise — Meilleurs vendeurs', api: '/CRUD/ClassementProduits', needsDates: true, dateParams: ['dateDebut', 'dateFin'], params: { byQuantite: true, byMarge: false, byMontant: false }, cols: ['NomMarch', 'QuantiteVendue', 'MontantTotal', 'MargeTotale'] },
        { id: 'factures_restantes_ventes', label: 'Ventes — Factures restantes', api: '/CRUD/GetVente', needsDates: true, dateParams: ['debut', 'fin'], filter: function (d) { return parseFloat(d.Montant_Restant) > 0; }, cols: ['OrderNumber', 'NomClient', 'FinalTotal', 'Montant_Restant', 'Montant_verse', 'OrderDateDetail', 'nom_completU'] },
        { id: 'factures_payees_ventes', label: 'Ventes — Factures payées', api: '/CRUD/GetVente', needsDates: true, dateParams: ['debut', 'fin'], filter: function (d) { return parseFloat(d.Montant_Restant) === 0; }, cols: ['OrderNumber', 'NomClient', 'FinalTotal', 'OrderDateDetail', 'nom_completU'] }
    ];

    var COLUMN_LABELS = {
        OrderNumber: 'N° Facture',
        NomClient: 'Client',
        FinalTotal: 'Montant total',
        Montant_Restant: 'Montant restant',
        Montant_verse: 'Montant versé',
        OrderDateDetail: 'Date',
        nom_completU: 'Vendeur',
        dateFact: 'Date',
        facture: 'N° Facture',
        nomClient: 'Client',
        montantTotal: 'Montant total',
        paiement: 'Paiement',
        restant: 'Restant',
        Description: 'Description',
        Montant: 'Montant',
        Facture: 'N° Facture',
        Date: 'Date',
        Client: 'Client',
        MontantTotal: 'Montant total',
        Benefice: 'Bénéfice',
        nom: 'Nom',
        telephone: 'Téléphone',
        adresse: 'Adresse',
        email: 'Email',
        dateDep: 'Date',
        nature: 'Nature',
        montant: 'Montant',
        categorie: 'Catégorie',
        NomMarch: 'Marchandise',
        PrixAchat: 'Prix d\'achat',
        PrixVente: 'Prix de vente',
        QteStock: 'Stock',
        reference: 'Référence',
        QuantiteVendue: 'Quantité vendue',
        MargeTotale: 'Marge totale',
        libelle: 'Libellé'
    };

    function getColumnLabel(colKey) {
        return COLUMN_LABELS[colKey] || colKey;
    }

    function fmt(val) {
        var n = parseFloat(val);
        return isNaN(n) ? (val || '') : n.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    }

    function isAmountColumn(col) {
        var c = (col || '').toLowerCase();
        return /montant|total|prix|benefice|marge|restant|paiement|cumul|revenu|quantite|stock/.test(c) &&
            !/number|date|order|detail|nom|reference/.test(c);
    }

    function isRightAlignColumn(colKey) {
        var c = (colKey || '').toLowerCase();
        if (c === 'orderdatedetail') return true;
        return isAmountColumn(colKey);
    }

    function buildTotalRow(dataArray, colKeys) {
        if (!dataArray || dataArray.length === 0) return '';
        var totals = {};
        for (var i = 0; i < colKeys.length; i++) {
            if (isAmountColumn(colKeys[i])) totals[i] = 0;
        }
        if (Object.keys(totals).length === 0) return '';

        dataArray.forEach(function (r) {
            for (var idx in totals) {
                var val = r[colKeys[idx]];
                var n = parseFloat(val);
                if (!isNaN(n)) totals[idx] += n;
            }
        });

        var cells = colKeys.map(function (key, i) {
            if (totals.hasOwnProperty(i))
                return '<td style="text-align:right;font-weight:bold;background:#f8f9fa;border-top:2px solid #574b90">' + fmt(totals[i]) + '</td>';
            if (i === 0) return '<td style="font-weight:bold;background:#f8f9fa;border-top:2px solid #574b90">Total</td>';
            return '<td style="background:#f8f9fa;border-top:2px solid #574b90"></td>';
        });
        return '<tr class="report-total-row">' + cells.join('') + '</tr>';
    }

    function loadReport(configId) {
        var cfg = REPORT_CONFIGS.find(function (c) { return c.id === configId; });
        if (!cfg) return;

        var params = {};
        if (cfg.needsDates) {
            var d1 = document.getElementById('reportDateDebut');
            var d2 = document.getElementById('reportDateFin');
            var debutVal = (d1 && d1.value ? d1.value : '').trim();
            var finVal = (d2 && d2.value ? d2.value : '').trim();
            if (!debutVal || !finVal) {
                alert('Veuillez sélectionner la période (du - au).');
                return;
            }
            var dp = cfg.dateParams || ['debut', 'fin'];
            params[dp[0]] = debutVal;
            params[dp[1]] = finVal;
        }
        if (cfg.needsCateg) {
            var catEl = document.getElementById('reportCategorie');
            if (catEl) params.categorie = catEl.value || '';
        }
        if (cfg.needsClientId) {
            var idC = document.getElementById('reportClientId');
            if (idC && idC.value) params.idC = idC.value;
            else {
                alert('Veuillez sélectionner un client.');
                return;
            }
        }
        if (cfg.params) {
            for (var k in cfg.params) params[k] = cfg.params[k];
        }

        var container = document.getElementById('centralReportContainer');
        if (!container) return;
        container.innerHTML = '<div class="text-center p-4"><i class="fas fa-spinner fa-spin fa-2x"></i> Chargement...</div>';

        $.ajax({
            url: cfg.api,
            method: 'GET',
            data: params,
            dataType: 'json',
            success: function (data) {
                try {
                    renderReport(data, cfg, container);
                } catch (e) {
                    container.innerHTML = '<div class="alert alert-danger">Erreur: ' + (e.message || e) + '</div>';
                }
            },
            error: function (xhr) {
                container.innerHTML = '<div class="alert alert-danger">Erreur lors du chargement : ' + (xhr.responseJSON && xhr.responseJSON.message ? xhr.responseJSON.message : xhr.statusText) + '</div>';
            }
        });
    }

    function renderReport(data, cfg, container) {
        var rows = [];
        var headers = [];
        var headerAligns = [];
        var dataArray = [];
        var totalRow = '';

        if (cfg.customRender === 'inventaire' && data && data.success && data.liste) {
            dataArray = data.liste;
            headers = ['Référence', 'Produit', 'Prix Achat', 'Prix Vente', 'Stock', 'Revenu Total', 'Cumul'];
            headerAligns = ['left', 'left', 'right', 'right', 'right', 'right', 'right'];
            var invColKeys = ['reference', 'NomProduit', 'PrixAchat', 'PrixVente', 'Stock', 'RevenuTotal', 'Cumul'];
            rows = dataArray.map(function (r) {
                return '<tr><td style="text-align:left">' + (r.reference || '') + '</td><td style="text-align:left">' + (r.NomProduit || '') + '</td><td style="text-align:right">' + fmt(r.PrixAchat) + '</td><td style="text-align:right">' + fmt(r.PrixVente) + '</td><td style="text-align:right">' + fmt(r.Stock) + '</td><td style="text-align:right">' + fmt(r.RevenuTotal) + '</td><td style="text-align:right">' + fmt(r.Cumul) + '</td></tr>';
            });
            totalRow = buildTotalRow(dataArray, invColKeys);
        } else if (cfg.customRender === 'venteDetail' && data && data.listeDetail) {
            dataArray = data.listeDetail;
            headers = ['Référence', 'Produit', 'Prix unitaire', 'Quantité', 'Montant'];
            headerAligns = ['left', 'left', 'right', 'right', 'right'];
            var vdColKeys = ['reference', 'nomProduit', 'prixUnitaire', 'quantite', 'montant'];
            rows = dataArray.map(function (r) {
                return '<tr><td style="text-align:left">' + (r.reference || '') + '</td><td style="text-align:left">' + (r.nomProduit || '') + '</td><td style="text-align:right">' + fmt(r.prixUnitaire) + '</td><td style="text-align:right">' + (r.quantite || '') + '</td><td style="text-align:right">' + fmt(r.montant) + '</td></tr>';
            });
            totalRow = buildTotalRow(dataArray, vdColKeys);
        } else if ((cfg.isRapportClient || cfg.isRapportFournisseur) && data && data.success && data.data) {
            dataArray = data.data;
            headers = ['Client/Fournisseur', 'Montant Total', 'Montant Versé', 'Montant Restant'];
            headerAligns = ['left', 'right', 'right', 'right'];
            var nomKey = cfg.isRapportFournisseur ? 'NomFourn' : 'NomClient';
            var rcColKeys = [nomKey, 'MontantTotal', 'MontantVerse', 'MontantRestant'];
            rows = dataArray.map(function (r) {
                return '<tr><td style="text-align:left">' + (r[nomKey] || '') + '</td><td style="text-align:right">' + fmt(r.MontantTotal) + '</td><td style="text-align:right">' + fmt(r.MontantVerse) + '</td><td style="text-align:right">' + fmt(r.MontantRestant) + '</td></tr>';
            });
            totalRow = buildTotalRow(dataArray, rcColKeys);
        } else if (Array.isArray(data)) {
            dataArray = cfg.filter ? data.filter(cfg.filter) : data;
            if (cfg.cols) {
                headers = cfg.cols.map(getColumnLabel);
                headerAligns = cfg.cols.map(function (col) { return isRightAlignColumn(col) ? 'right' : 'left'; });
                rows = dataArray.map(function (r) {
                    var cells = cfg.cols.map(function (col) {
                        var v = r[col];
                        if (typeof v === 'number' || (typeof v === 'string' && !isNaN(parseFloat(v)))) return '<td style="text-align:right">' + fmt(v) + '</td>';
                        return '<td style="text-align:left">' + (v || '') + '</td>';
                    });
                    return '<tr>' + cells.join('') + '</tr>';
                });
                totalRow = buildTotalRow(dataArray, cfg.cols);
            }
        } else if (data && typeof data === 'object') {
            if (data.success === false) {
                container.innerHTML = '<div class="alert alert-warning">' + (data.message || 'Aucune donnée') + '</div>';
                return;
            }
            if (Array.isArray(data.data)) dataArray = data.data;
            else if (Array.isArray(data)) dataArray = data;
            if (cfg.cols) {
                headers = cfg.cols.map(getColumnLabel);
                headerAligns = cfg.cols.map(function (col) { return isRightAlignColumn(col) ? 'right' : 'left'; });
                rows = dataArray.map(function (r) {
                    var cells = cfg.cols.map(function (col) {
                        var v = r[col];
                        if (typeof v === 'number' || (typeof v === 'string' && !isNaN(parseFloat(v)))) return '<td style="text-align:right">' + fmt(v) + '</td>';
                        return '<td style="text-align:left">' + (v || '') + '</td>';
                    });
                    return '<tr>' + cells.join('') + '</tr>';
                });
                totalRow = buildTotalRow(dataArray, cfg.cols);
            }
        }

        if (rows.length === 0 && !cfg.isRapportClient && !cfg.isRapportFournisseur && cfg.customRender !== 'inventaire') {
            container.innerHTML = '<div class="alert alert-info">Aucune donnée pour cette période.</div>';
            return;
        }

        var ths = headers.map(function (h, i) {
            var align = (headerAligns && headerAligns[i] !== undefined) ? headerAligns[i] : 'left';
            return '<th style="text-align:' + align + '">' + h + '</th>';
        }).join('');
        var html = '<div id="centralReportPrintArea"><table class="table table-bordered table-striped"><thead><tr>' + ths + '</tr></thead><tbody>' + rows.join('') + (totalRow ? totalRow : '') + '</tbody></table></div>';
        container.innerHTML = html;

        var actionBar = document.getElementById('centralReportActionBar');
        if (actionBar && typeof window.ReportUtils !== 'undefined') {
            var titleParams = {};
            if (cfg.needsDates) {
                titleParams.dateDebutElId = 'reportDateDebut';
                titleParams.dateFinElId = 'reportDateFin';
            }
            if (cfg.needsClientId) titleParams.clientNameElId = 'reportClientId';
            if (cfg.needsCateg || cfg.id === 'rapport_depenses' || cfg.id === 'liste_marchandises') titleParams.categorieElId = 'reportCategorie';
            actionBar.innerHTML = window.ReportUtils.createReportActionBar('centralReportPrintArea', cfg.label, cfg.id, titleParams);
            actionBar.style.display = 'block';
        }
    }

    function openRapportsEtatsModal() {
        if (typeof openModal === 'function') {
            openModal('RapportsEtatsModal');
        } else {
            var modal = document.getElementById('RapportsEtatsModal');
            if (modal) modal.style.display = 'block';
        }
    }

    function closeRapportsEtatsModal() {
        if (typeof closeModal === 'function') {
            closeModal('RapportsEtatsModal');
        } else {
            var modal = document.getElementById('RapportsEtatsModal');
            if (modal) modal.style.display = 'none';
        }
    }

    function initReportsCentral() {
        var sel = document.getElementById('centralReportSelect');
        if (!sel) return;
        sel.innerHTML = '<option value="">-- Choisir un rapport --</option>' + REPORT_CONFIGS.map(function (c) {
            return '<option value="' + c.id + '">' + c.label + '</option>';
        }).join('');

        sel.onchange = function () {
            var id = this.value;
            var cfg = REPORT_CONFIGS.find(function (c) { return c.id === id; });
            var dateRow = document.getElementById('centralReportDateRow');
            var categRow = document.getElementById('centralReportCategRow');
            var clientRow = document.getElementById('centralReportClientRow');
            if (dateRow) {
                dateRow.style.display = (cfg && cfg.needsDates) ? 'flex' : 'none';
                if (cfg && cfg.needsDates) {
                    var now = new Date();
                    var y = now.getFullYear();
                    var defStart = y + '-01-01T00:00';
                    var defEnd = y + '-12-31T23:59';
                    var d1 = document.getElementById('reportDateDebut');
                    var d2 = document.getElementById('reportDateFin');
                    if (d1) d1.value = defStart;
                    if (d2) d2.value = defEnd;
                }
            }
            if (categRow) categRow.style.display = (cfg && (cfg.needsCateg || cfg.id === 'rapport_depenses' || cfg.id === 'liste_marchandises')) ? 'flex' : 'none';
            if (clientRow) clientRow.style.display = (cfg && cfg.needsClientId) ? 'flex' : 'none';
            if (cfg && (cfg.needsCateg || cfg.id === 'liste_marchandises')) {
                if (cfg.id === 'rapport_depenses') loadCategoriesForReport('reportCategorie', '/CRUD/GetCategorie');
                if (cfg.id === 'liste_marchandises') loadCategoriesForReport('reportCategorie', '/CRUD/GetCategorieproduit');
            }
            if (cfg && cfg.needsClientId) loadClientsForReport();
            document.getElementById('centralReportContainer').innerHTML = '';
            document.getElementById('centralReportActionBar').innerHTML = '';
            document.getElementById('centralReportActionBar').style.display = 'none';
        };

        var btn = document.getElementById('centralReportLoadBtn');
        if (btn) btn.onclick = function () {
            var id = sel.value;
            if (!id) { alert('Choisissez un rapport.'); return; }
            loadReport(id);
        };
    }

    function loadCategoriesForReport(selectId, url) {
        $.get(url, function (data) {
            var sel = document.getElementById(selectId);
            if (!sel) return;
            sel.innerHTML = '<option value="">-- Toutes --</option>';
            var items = Array.isArray(data) ? data : (data.data || []);
            items.forEach(function (c) {
                var opt = document.createElement('option');
                opt.value = c.IdCat || c.IdCategorie || c.id || '';
                opt.textContent = c.libelle || c.nom || '';
                sel.appendChild(opt);
            });
        });
    }

    function loadClientsForReport() {
        $.get('/CRUD/GetClient', function (data) {
            var sel = document.getElementById('reportClientId');
            if (!sel) return;
            sel.innerHTML = '<option value="">-- Choisir un client --</option>';
            var items = Array.isArray(data) ? data : (data.data || []);
            items.forEach(function (c) {
                var opt = document.createElement('option');
                opt.value = c.IdClient || c.id || '';
                opt.textContent = (c.libelle || c.nom || '') + ' (' + (c.TelClient || '') + ')';
                sel.appendChild(opt);
            });
        });
    }

    window.RapportsEtats = {
        open: openRapportsEtatsModal,
        close: closeRapportsEtatsModal,
        init: initReportsCentral,
        loadReport: loadReport
    };

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', initReportsCentral);
    } else {
        initReportsCentral();
    }
})();
