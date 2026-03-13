/**
 * Utilitaires communs pour l'impression, PDF, WhatsApp et Email des rapports
 */
(function (window) {
    'use strict';

    function formatValeurMilier(val) {
        const n = parseFloat(val) || 0;
        return n.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    }

    function getReportTitle() {
        return document.title || 'Rapport';
    }

    /**
     * Construit le texte du titre complet du rapport (boutique, titre, dates, autres params)
     * @param {string} reportTitle - Titre du document
     * @param {object} titleParams - { boutiqueName, dateDebut, dateFin, clientName, categorie, ... }
     */
    function buildReportHeaderText(reportTitle, titleParams) {
        const opts = titleParams || {};
        const parts = [];
        const boutique = (opts.boutiqueName || (typeof window.reportBoutiqueName !== 'undefined' ? window.reportBoutiqueName : '')).trim();
        if (boutique) parts.push(boutique);
        parts.push(reportTitle || 'Rapport');
        if (opts.dateDebut && opts.dateFin) {
            const d1 = (opts.dateDebut + '').split('T')[0] || opts.dateDebut;
            const d2 = (opts.dateFin + '').split('T')[0] || opts.dateFin;
            parts.push('du ' + d1 + ' au ' + d2);
        }
        if (opts.clientName) parts.push('Client : ' + opts.clientName);
        if (opts.categorie) parts.push('Catégorie : ' + opts.categorie);
        return parts.join(' — ');
    }

    /**
     * Lit les paramètres du titre depuis le DOM (dates, client, catégorie)
     * @param {object} titleParams - { dateDebutElId, dateFinElId, clientNameElId, categorieElId } ou valeurs directes
     */
    function readTitleParamsFromDom(titleParams) {
        if (!titleParams) return {};
        const out = {
            boutiqueName: typeof window.reportBoutiqueName !== 'undefined' ? window.reportBoutiqueName : '',
            logoUrl: typeof window.reportLogo !== 'undefined' ? window.reportLogo : ''
        };
        if (titleParams.dateDebutElId) {
            const el = document.getElementById(titleParams.dateDebutElId);
            if (el) out.dateDebut = el.value || el.textContent || '';
        }
        if (titleParams.dateFinElId) {
            const el = document.getElementById(titleParams.dateFinElId);
            if (el) out.dateFin = el.value || el.textContent || '';
        }
        if (titleParams.clientNameElId) {
            const el = document.getElementById(titleParams.clientNameElId);
            if (el) out.clientName = el.value || el.textContent || el.options?.[el.selectedIndex]?.text || '';
        } else if (titleParams.clientName) out.clientName = titleParams.clientName;
        if (titleParams.categorieElId) {
            const el = document.getElementById(titleParams.categorieElId);
            if (el) out.categorie = el.options?.[el.selectedIndex]?.text || el.value || '';
        } else if (titleParams.categorie) out.categorie = titleParams.categorie;
        return out;
    }

    function escapeHtml(s) {
        if (!s) return '';
        return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    }

    function buildReportHeaderHtml(reportTitle, titleParams) {
        const opts = titleParams || {};
        const logoUrl = opts.logoUrl || (typeof window.reportLogo !== 'undefined' ? window.reportLogo : '');
        const headerText = buildReportHeaderText(reportTitle, opts);
        const safeText = escapeHtml(headerText);
        if (logoUrl && logoUrl.length > 10) {
            return '<div class="d-flex align-items-center gap-3" style="margin-bottom:12px; padding:8px 0; border-bottom:2px solid #574b90;"><img src="' + logoUrl.replace(/"/g, '&quot;') + '" alt="Logo" style="max-height:48px; max-width:80px; object-fit:contain;" /><span style="font-size:16px; font-weight:bold; color:#333;">' + safeText + '</span></div>';
        }
        return '<div style="font-size:16px; font-weight:bold; margin-bottom:12px; padding:8px 0; border-bottom:2px solid #574b90; color:#333;">' + safeText + '</div>';
    }

    /**
     * Met à jour ou crée l'en-tête du rapport dans le conteneur
     */
    function refreshReportHeader(containerId, reportTitle, titleParams) {
        const el = document.getElementById(containerId);
        if (!el) return;
        const merged = Object.assign({}, readTitleParamsFromDom(titleParams || {}), titleParams || {});
        const headerHtml = buildReportHeaderHtml(reportTitle, merged);
        let headerDiv = el.querySelector('.report-header-title');
        if (!headerDiv) {
            headerDiv = document.createElement('div');
            headerDiv.className = 'report-header-title';
            el.insertBefore(headerDiv, el.firstChild);
        }
        headerDiv.innerHTML = headerHtml;
    }

    /**
     * Préfixe l'en-tête du rapport (appelé à la création de la barre d'actions)
     */
    function prependReportHeader(containerId, reportTitle, titleParams) {
        const el = document.getElementById(containerId);
        if (!el || !reportTitle) return;
        const merged = Object.assign({}, readTitleParamsFromDom(titleParams || {}), titleParams || {});
        const headerHtml = buildReportHeaderHtml(reportTitle, merged);
        let headerDiv = el.querySelector('.report-header-title');
        if (!headerDiv) {
            headerDiv = document.createElement('div');
            headerDiv.className = 'report-header-title';
            el.insertBefore(headerDiv, el.firstChild);
        }
        headerDiv.innerHTML = headerHtml;
        el.setAttribute('data-report-title', reportTitle);
        el.setAttribute('data-report-params', JSON.stringify(titleParams || {}));
    }

    /**
     * Imprime le contenu d'un élément
     */
    function printReport(containerId, title, titleParams) {
        const el = document.getElementById(containerId);
        if (!el) {
            alert('Contenu du rapport introuvable.');
            return;
        }
        const params = JSON.parse(el.getAttribute('data-report-params') || '{}');
        refreshReportHeader(containerId, title || el.getAttribute('data-report-title') || getReportTitle(), params);
        const merged = Object.assign({}, readTitleParamsFromDom(params), params);
        const t = buildReportHeaderText(title || el.getAttribute('data-report-title') || getReportTitle(), merged);
        const logoUrl = merged.logoUrl || (typeof window.reportLogo !== 'undefined' ? window.reportLogo : '');
        const logoHtml = (logoUrl && logoUrl.length > 10) ? '<img src="' + logoUrl + '" alt="Logo" style="max-height:48px; max-width:80px; object-fit:contain; margin-right:12px; vertical-align:middle;" />' : '';
        const printWindow = window.open('', '_blank', 'width=900,height=700');
        printWindow.document.write(`
            <!DOCTYPE html>
            <html>
            <head>
                <title>${t}</title>
                <link href="https://cdn.jsdelivr.net/npm/bootstrap@5.3.0/dist/css/bootstrap.min.css" rel="stylesheet">
                <link href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.0.0/css/all.min.css" rel="stylesheet">
                <style>
                    body { font-family: Arial, sans-serif; padding: 20px; }
                    table { width: 100%; border-collapse: collapse; }
                    th, td { border: 1px solid #ddd; padding: 8px; text-align: left; }
                    th { background: #574b90; color: white; }
                    .report-title { font-size: 18px; font-weight: bold; margin-bottom: 15px; display: flex; align-items: center; }
                    @media print { body { padding: 0; } }
                </style>
            </head>
            <body>
                <div class="report-title">${logoHtml}<span>${t}</span></div>
                <div class="report-content">${el.innerHTML}</div>
            </body>
            </html>
        `);
        printWindow.document.close();
        printWindow.focus();
        setTimeout(function () {
            printWindow.print();
            printWindow.close();
        }, 500);
    }

    /**
     * Génère un PDF du rapport
     * @param {string} containerId - ID du conteneur
     * @param {string} filename - Nom du fichier PDF
     * @param {string} title - Titre du rapport
     * @param {boolean} skipDownload - Si true, ne pas télécharger, retourner le blob uniquement
     * @returns {Promise<Blob>} - Blob du PDF
     */
    function generateReportPDF(containerId, filename, title, skipDownload) {
        return new Promise(function (resolve, reject) {
            const el = document.getElementById(containerId);
            if (!el) {
                reject(new Error('Contenu du rapport introuvable.'));
                return;
            }
            const params = JSON.parse(el.getAttribute('data-report-params') || '{}');
            refreshReportHeader(containerId, title || el.getAttribute('data-report-title'), params);
            var h2c = (typeof html2canvas !== 'undefined' ? html2canvas : (typeof window !== 'undefined' && window.html2canvas));
            var jspdfLib = (typeof window !== 'undefined' && window.jspdf);
            if (!h2c || !jspdfLib) {
                reject(new Error('Bibliothèques jsPDF et html2canvas requises. Vérifiez qu\'elles sont chargées avant reports-utils.js.'));
                return;
            }
            var jsPDF = jspdfLib.jsPDF || jspdfLib;
            var maxH = Math.min((el.scrollHeight || 4000), 3500);
            h2c(el, {
                scale: 0.9,
                height: maxH,
                useCORS: true,
                allowTaint: true,
                backgroundColor: '#ffffff',
                logging: false
            }).then(function (canvas) {
                const imgData = canvas.toDataURL('image/jpeg', 0.65);
                const pdf = new jsPDF('p', 'mm', 'a4');
                const imgWidth = 190;
                const imgHeight = (canvas.height * imgWidth) / canvas.width;
                pdf.addImage(imgData, 'JPEG', 10, 10, imgWidth, Math.min(imgHeight, 270));
                if (imgHeight > 270) {
                    pdf.addPage();
                    pdf.addImage(imgData, 'JPEG', 10, 10 - 270, imgWidth, imgHeight - 270);
                }
                const fname = ((filename || 'rapport') + '').replace(/\.pdf$/i, '') + '.pdf';
                const blob = pdf.output('blob');
                if (!skipDownload) pdf.save(fname);
                resolve(blob);
            }).catch(reject);
        });
    }

    /**
     * Convertit un Blob en base64
     */
    function blobToBase64(blob) {
        return new Promise(function (resolve, reject) {
            const r = new FileReader();
            r.onload = function () {
                const dataUrl = r.result;
                const base64 = dataUrl.split(',')[1];
                resolve(base64 || '');
            };
            r.onerror = reject;
            r.readAsDataURL(blob);
        });
    }

    /**
     * Ouvre le modal WhatsApp avec indicatif pays et numéro (comme openWhatsAppModal pour factures)
     */
    function openReportWhatsAppModal(containerId, reportTitle, filename, titleParams) {
        const modalId = 'reportWhatsAppModal';
        let modal = document.getElementById(modalId);
        const el = document.getElementById(containerId);
        const params = titleParams || (el ? JSON.parse(el.getAttribute('data-report-params') || '{}') : {});
        if (!modal) {
            modal = document.createElement('div');
            modal.id = modalId;
            modal.className = 'report-email-modal';
            modal.style.cssText = 'display:none; position:fixed; top:0; left:0; width:100%; height:100%; background:rgba(0,0,0,0.6); z-index:99999;';
            modal.innerHTML = '<div class="report-email-modal-content" style="background:#fff;padding:25px;border-radius:12px;max-width:420px;margin:10% auto;"><h5 style="margin-bottom:15px;"><i class="fas fa-whatsapp" style="color:#25D366;"></i> Envoyer par WhatsApp</h5><p style="font-size:13px; color:#666;">Entrez le numéro avec indicatif pays. Le rapport sera envoyé en PDF :</p><div class="d-flex gap-2 mb-2"><select id="reportWhatsAppCountry" class="form-select" style="width:140px;"></select><input type="text" id="reportWhatsAppPhone" class="form-control flex-grow-1" placeholder="77 123 45 67" maxlength="20"></div><div style="display:flex; gap:10px; justify-content:flex-end;"><button type="button" class="btn btn-secondary" onclick="window.ReportUtils.closeReportWhatsAppModal()">Annuler</button><button type="button" class="btn btn-success" id="reportWhatsAppSendBtn" style="background:#25D366; border-color:#25D366;"><i class="fas fa-paper-plane"></i> Envoyer</button></div></div></div>';
            document.body.appendChild(modal);
        }
        modal.dataset.containerId = containerId;
        modal.dataset.reportTitle = reportTitle;
        modal.dataset.filename = filename;
        modal.dataset.titleParams = JSON.stringify(params);
        var sendBtn = document.getElementById('reportWhatsAppSendBtn');
        if (sendBtn && !sendBtn._reportBound) {
            sendBtn._reportBound = true;
            sendBtn.onclick = function () {
                const m = document.getElementById('reportWhatsAppModal');
                const cId = m.dataset.containerId || containerId;
                const rTitle = m.dataset.reportTitle || reportTitle;
                const fName = m.dataset.filename || filename;
                const tParams = JSON.parse(m.dataset.titleParams || '{}');
                const countryEl = document.getElementById('reportWhatsAppCountry');
                const phoneEl = document.getElementById('reportWhatsAppPhone');
                const dial = ((countryEl && countryEl.value) || '+221').replace('+', '');
                const raw = ((phoneEl && phoneEl.value) || '').replace(/\D/g, '');
                const phone = raw ? dial + raw : '';
                if (!phone) { alert('Veuillez saisir un numéro de téléphone.'); return; }
                window.ReportUtils.sendReportViaWhatsApp(cId, phone, rTitle, fName, tParams);
            };
        }
        var phoneEl = document.getElementById('reportWhatsAppPhone');
        if (phoneEl) phoneEl.value = '';
        if (typeof buildPhoneCountrySelect === 'function') buildPhoneCountrySelect('reportWhatsAppCountry', '+221');
        else {
            var sel = document.getElementById('reportWhatsAppCountry');
            if (sel) sel.innerHTML = '<option value="+221">+221 Sénégal</option><option value="+33">+33 France</option><option value="+225">+225 Côte d\'Ivoire</option>';
        }
        modal.style.display = 'block';
    }

    function closeReportWhatsAppModal() {
        const m = document.getElementById('reportWhatsAppModal');
        if (m) m.style.display = 'none';
    }

    function showReportLoadingOverlay(show) {
        var id = 'reportLoadingOverlay';
        var ov = document.getElementById(id);
        if (show) {
            if (!ov) {
                ov = document.createElement('div');
                ov.id = id;
                ov.style.cssText = 'position:fixed; top:0; left:0; width:100%; height:100%; background:rgba(0,0,0,0.6); z-index:100000; display:flex; justify-content:center; align-items:center;';
                ov.innerHTML = '<div style="background:white; padding:30px; border-radius:12px; text-align:center;"><i class="fas fa-spinner fa-spin fa-3x" style="color:#574b90;"></i><p style="margin-top:15px;">Génération du PDF en cours...</p></div>';
                document.body.appendChild(ov);
            }
            ov.style.display = 'flex';
        } else if (ov) {
            ov.style.display = 'none';
        }
    }

    function sendReportViaWhatsApp(containerId, phone, reportTitle, filename, titleParams) {
        closeReportWhatsAppModal();
        const el = document.getElementById(containerId);
        const params = titleParams || (el ? JSON.parse(el.getAttribute('data-report-params') || '{}') : {});
        const merged = Object.assign({}, readTitleParamsFromDom(params), params);
        const fullTitle = buildReportHeaderText(reportTitle, merged);
        const msg = fullTitle + '\n\nVeuillez trouver le rapport en pièce jointe.';

        const btn = document.querySelector('#reportWhatsAppSendBtn');
        if (btn) { btn.disabled = true; btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Envoi...'; }

        showReportLoadingOverlay(true);
        generateReportPDF(containerId, filename, reportTitle, true).then(function (blob) {
            return blobToBase64(blob);
        }).then(function (base64) {
            const url = (typeof window !== 'undefined' && window.sendReportWhatsAppUrl) ? window.sendReportWhatsAppUrl : '/CRUD/SendReportWhatsApp';
            const token = (document.querySelector('input[name="__RequestVerificationToken"]') || {}).value || '';
            const body = 'phone=' + encodeURIComponent(phone) + '&message=' + encodeURIComponent(msg) + '&pdfBase64=' + encodeURIComponent(base64) + '&filename=' + encodeURIComponent((filename || 'rapport') + '.pdf') + (token ? '&__RequestVerificationToken=' + encodeURIComponent(token) : '');
            return fetch(url, {
                method: 'POST',
                headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
                body: body
            });
        }).then(function (r) {
            if (!r.ok) throw new Error('Erreur serveur ' + r.status);
            return r.json().catch(function () { return { success: false, message: 'Réponse invalide du serveur.' }; });
        }).then(function (data) {
            showReportLoadingOverlay(false);
            if (btn) { btn.disabled = false; btn.innerHTML = '<i class="fas fa-paper-plane"></i> Envoyer'; }
            if (data && data.success) {
                alert('Rapport envoyé par WhatsApp avec succès.');
            } else {
                alert((data && data.message) || 'Erreur lors de l\'envoi.');
            }
        }).catch(function (err) {
            showReportLoadingOverlay(false);
            if (btn) { btn.disabled = false; btn.innerHTML = '<i class="fas fa-paper-plane"></i> Envoyer'; }
            alert('Erreur : ' + (err.message || err));
        });
    }

    /**
     * Ouvre le modal Email (comme openEmailModal pour factures)
     */
    function openReportEmailModal(containerId, reportTitle, filename, titleParams) {
        const modalId = 'reportEmailModal';
        let modal = document.getElementById(modalId);
        const el = document.getElementById(containerId);
        const params = titleParams || (el ? JSON.parse(el.getAttribute('data-report-params') || '{}') : {});
        if (!modal) {
            modal = document.createElement('div');
            modal.id = modalId;
            modal.className = 'report-email-modal';
            modal.style.cssText = 'display:none; position:fixed; top:0; left:0; width:100%; height:100%; background:rgba(0,0,0,0.6); z-index:99999;';
            modal.innerHTML = '<div class="report-email-modal-content" style="background:#fff;padding:25px;border-radius:12px;max-width:420px;margin:10% auto;"><h5 style="margin-bottom:15px;"><i class="fas fa-envelope" style="color:#574b90;"></i> Envoyer par Email</h5><p style="font-size:13px; color:#666;">Entrez l\'adresse email. Le rapport sera envoyé en PDF :</p><input type="email" id="reportEmailAddr" class="form-control" placeholder="email@exemple.com" style="margin-bottom:15px;"><div style="display:flex; gap:10px; justify-content:flex-end;"><button type="button" class="btn btn-secondary" onclick="window.ReportUtils.closeReportEmailModal()">Annuler</button><button type="button" class="btn btn-primary" id="reportEmailSendBtn"><i class="fas fa-paper-plane"></i> Envoyer</button></div></div></div>';
            document.body.appendChild(modal);
        }
        modal.dataset.containerId = containerId;
        modal.dataset.reportTitle = reportTitle;
        modal.dataset.filename = filename;
        modal.dataset.titleParams = JSON.stringify(params);
        var sendBtn = document.getElementById('reportEmailSendBtn');
        if (sendBtn && !sendBtn._reportBound) {
            sendBtn._reportBound = true;
            sendBtn.onclick = function () {
                const m = document.getElementById('reportEmailModal');
                const cId = m.dataset.containerId || containerId;
                const rTitle = m.dataset.reportTitle || reportTitle;
                const fName = m.dataset.filename || filename;
                const tParams = JSON.parse(m.dataset.titleParams || '{}');
                const email = (document.getElementById('reportEmailAddr').value || '').trim();
                if (!email) { alert('Veuillez saisir une adresse email.'); return; }
                window.ReportUtils.sendReportViaEmail(cId, email, rTitle, fName, tParams);
            };
        }
        var emailEl = document.getElementById('reportEmailAddr');
        if (emailEl) emailEl.value = '';
        modal.style.display = 'block';
    }

    function closeReportEmailModal() {
        const m = document.getElementById('reportEmailModal');
        if (m) m.style.display = 'none';
    }

    function sendReportViaEmail(containerId, email, reportTitle, filename, titleParams) {
        closeReportEmailModal();
        const el = document.getElementById(containerId);
        const params = titleParams || (el ? JSON.parse(el.getAttribute('data-report-params') || '{}') : {});
        const merged = Object.assign({}, readTitleParamsFromDom(params), params);
        const fullTitle = buildReportHeaderText(reportTitle, merged);
        const subject = fullTitle + ' - Document joint';
        const message = 'Veuillez trouver le rapport demandé en pièce jointe.\n\n' + fullTitle + '\n\nCordialement.';

        const btn = document.querySelector('#reportEmailSendBtn');
        if (btn) { btn.disabled = true; btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Envoi...'; }

        showReportLoadingOverlay(true);
        generateReportPDF(containerId, filename, reportTitle, true).then(function (blob) {
            return blobToBase64(blob);
        }).then(function (base64) {
            const url = (typeof window !== 'undefined' && window.sendReportEmailUrl) ? window.sendReportEmailUrl : '/CRUD/SendReportEmail';
            const token = (document.querySelector('input[name="__RequestVerificationToken"]') || {}).value || '';
            const body = 'to=' + encodeURIComponent(email) + '&subject=' + encodeURIComponent(subject) + '&message=' + encodeURIComponent(message) + '&attachmentBase64=' + encodeURIComponent(base64) + '&attachmentFilename=' + encodeURIComponent((filename || 'rapport') + '.pdf') + (token ? '&__RequestVerificationToken=' + encodeURIComponent(token) : '');
            return fetch(url, {
                method: 'POST',
                headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
                body: body
            });
        }).then(function (r) {
            if (!r.ok) throw new Error('Erreur serveur ' + r.status);
            return r.json().catch(function () { return { success: false, message: 'Réponse invalide du serveur.' }; });
        }).then(function (data) {
            showReportLoadingOverlay(false);
            if (btn) { btn.disabled = false; btn.innerHTML = '<i class="fas fa-paper-plane"></i> Envoyer'; }
            if (data && data.success) {
                alert('Rapport envoyé par email avec succès.');
            } else {
                alert((data && data.message) || 'Erreur lors de l\'envoi.');
            }
        }).catch(function (err) {
            showReportLoadingOverlay(false);
            if (btn) { btn.disabled = false; btn.innerHTML = '<i class="fas fa-paper-plane"></i> Envoyer'; }
            alert('Erreur : ' + (err.message || err));
        });
    }

    function downloadReportPDF(containerId, filename, title, titleParams) {
        const el = document.getElementById(containerId);
        const params = titleParams || (el ? JSON.parse(el.getAttribute('data-report-params') || '{}') : {});
        generateReportPDF(containerId, filename, title, false).catch(function (e) {
            alert('Erreur lors de la génération du PDF : ' + (e && e.message ? e.message : e));
        });
    }

    /**
     * Gère le clic sur un bouton de rapport (appelé par onclick direct OU par délégation)
     * @param {HTMLElement} btn - Le bouton cliqué
     * @param {string} action - 'print' | 'download' | 'whatsapp' | 'email'
     */
    function handleReportBtnClick(btn, action) {
        if (!btn) return;
        if (!window.ReportUtils) {
            alert('Module de rapports non chargé. Rechargez la page.');
            return;
        }
        var cId = btn.getAttribute('data-container-id');
        var title = (btn.getAttribute('data-report-title') || '').replace(/&quot;/g, '"');
        var fn = btn.getAttribute('data-filename') || '';
        if (!cId) {
            if (typeof console !== 'undefined') console.warn('[ReportUtils] data-container-id manquant');
            return;
        }
        var containerEl = document.getElementById(cId);
        if (!containerEl) {
            alert('Zone du rapport introuvable. Rechargez la page.');
            return;
        }
        if (action === 'print') {
            window.ReportUtils.printReport(cId, title);
        } else if (action === 'download') {
            window.ReportUtils.downloadReportPDF(cId, fn, title);
        } else if (action === 'whatsapp-boutique') {
            var phone = (typeof window !== 'undefined' && window.reportBoutiquePhone) ? String(window.reportBoutiquePhone || '').trim() : '';
            if (!phone) {
                alert('Numéro de la boutique non configuré. Vérifiez les paramètres de l\'activité.');
                return;
            }
            var el = document.getElementById(cId);
            var params = el ? (function () { try { return JSON.parse(el.getAttribute('data-report-params') || '{}'); } catch (e) { return {}; } })() : {};
            window.ReportUtils.sendReportViaWhatsApp(cId, phone, title, fn, params);
        } else if (action === 'whatsapp') {
            var el = document.getElementById(cId);
            var params = el ? (function () { try { return JSON.parse(el.getAttribute('data-report-params') || '{}'); } catch (e) { return {}; } })() : {};
            window.ReportUtils.openReportWhatsAppModal(cId, title, fn, params);
        } else if (action === 'email') {
            var el = document.getElementById(cId);
            var params = el ? (function () { try { return JSON.parse(el.getAttribute('data-report-params') || '{}'); } catch (e) { return {}; } })() : {};
            window.ReportUtils.openReportEmailModal(cId, title, fn, params);
        }
    }

    /**
     * Crée une barre d'actions pour un rapport
     * Utilise onclick direct + data-* pour fiabilité maximale
     * @param {string} containerId - ID du conteneur
     * @param {string} reportTitle - Titre du rapport
     * @param {string} filename - Nom du fichier PDF (sans .pdf)
     * @param {object} titleParams - { dateDebutElId, dateFinElId, clientNameElId, categorieElId } pour le titre
     */
    function createReportActionBar(containerId, reportTitle, filename, titleParams) {
        prependReportHeader(containerId, reportTitle, titleParams);
        const fn = ((filename || (reportTitle || 'rapport').replace(/\s+/g, '_').replace(/[^a-zA-Z0-9_-]/g, '')) + '').replace(/\.pdf$/i, '');
        const safeTitle = (reportTitle || '').replace(/"/g, '&quot;');
        return `
            <div class="report-actions-bar d-flex gap-2 flex-wrap mb-2" style="padding:8px 0;">
                <button type="button" class="btn btn-sm btn-outline-secondary report-action-print" data-container-id="${containerId}" data-report-title="${safeTitle}" onclick="window.ReportUtils&&window.ReportUtils.handleReportBtnClick(this,'print')">
                    <i class="fas fa-print"></i> Imprimer
                </button>
                <button type="button" class="btn btn-sm btn-outline-success report-action-download" data-container-id="${containerId}" data-filename="${fn}" data-report-title="${safeTitle}" onclick="window.ReportUtils&&window.ReportUtils.handleReportBtnClick(this,'download')">
                    <i class="fas fa-file-pdf"></i> Télécharger PDF
                </button>
                <button type="button" class="btn btn-sm btn-success report-action-whatsapp-boutique" style="background:#25D366; border-color:#25D366;" data-container-id="${containerId}" data-report-title="${safeTitle}" data-filename="${fn}" onclick="window.ReportUtils&&window.ReportUtils.handleReportBtnClick(this,'whatsapp-boutique')">
                    <i class="fab fa-whatsapp"></i> Envoyer WhatsApp Boutique
                </button>
                <button type="button" class="btn btn-sm btn-success report-action-whatsapp" style="background:#128C7E; border-color:#128C7E;" data-container-id="${containerId}" data-report-title="${safeTitle}" data-filename="${fn}" onclick="window.ReportUtils&&window.ReportUtils.handleReportBtnClick(this,'whatsapp')">
                    <i class="fab fa-whatsapp"></i> Envoyer WhatsApp
                </button>
                <button type="button" class="btn btn-sm btn-outline-primary report-action-email" data-container-id="${containerId}" data-report-title="${safeTitle}" data-filename="${fn}" onclick="window.ReportUtils&&window.ReportUtils.handleReportBtnClick(this,'email')">
                    <i class="fas fa-envelope"></i> Envoyer Email
                </button>
            </div>
        `;
    }

    function initReportModalClickOutside() {
        document.addEventListener('click', function (e) {
            var wModal = document.getElementById('reportWhatsAppModal');
            var eModal = document.getElementById('reportEmailModal');
            if (wModal && wModal.style.display === 'block' && e.target === wModal) closeReportWhatsAppModal();
            if (eModal && eModal.style.display === 'block' && e.target === eModal) closeReportEmailModal();
        });
    }

    function initReportActionDelegation() {
        initReportModalClickOutside();
        document.addEventListener('click', function (e) {
            var btn = null;
            var sel = '.report-action-print, .report-action-download, .report-action-whatsapp, .report-action-whatsapp-boutique, .report-action-email';
            if (e.target.closest) {
                btn = e.target.closest(sel);
            } else {
                var n = e.target;
                while (n && n !== document) {
                    if (n.classList && (n.classList.contains('report-action-print') || n.classList.contains('report-action-download') || n.classList.contains('report-action-whatsapp') || n.classList.contains('report-action-whatsapp-boutique') || n.classList.contains('report-action-email'))) {
                        btn = n;
                        break;
                    }
                    n = n.parentNode;
                }
            }
            if (!btn) return;
            var action = btn.classList.contains('report-action-print') ? 'print' : btn.classList.contains('report-action-download') ? 'download' : btn.classList.contains('report-action-whatsapp-boutique') ? 'whatsapp-boutique' : btn.classList.contains('report-action-whatsapp') ? 'whatsapp' : btn.classList.contains('report-action-email') ? 'email' : null;
            if (action) {
                e.preventDefault();
                e.stopPropagation();
                handleReportBtnClick(btn, action);
            }
        }, true);
    }

    window.ReportUtils = {
        printReport: printReport,
        generateReportPDF: generateReportPDF,
        downloadReportPDF: downloadReportPDF,
        openReportWhatsAppModal: openReportWhatsAppModal,
        closeReportWhatsAppModal: closeReportWhatsAppModal,
        sendReportViaWhatsApp: sendReportViaWhatsApp,
        openReportEmailModal: openReportEmailModal,
        closeReportEmailModal: closeReportEmailModal,
        sendReportViaEmail: sendReportViaEmail,
        createReportActionBar: createReportActionBar,
        handleReportBtnClick: handleReportBtnClick,
        formatValeurMilier: formatValeurMilier,
        buildReportHeaderText: buildReportHeaderText,
        refreshReportHeader: refreshReportHeader,
        prependReportHeader: prependReportHeader
    };

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', initReportActionDelegation);
    } else {
        initReportActionDelegation();
    }

})(window);
