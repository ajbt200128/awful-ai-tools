;;; export.el --- Static report export -*- lexical-binding: t; -*-
;;; Export trusted, tracked prose with bundled Org, without loading a user profile.
(require 'ox-html)
(require 'xml)
(setq org-export-use-babel nil
      org-html-htmlize-output-type nil
      org-export-allow-bind-keywords nil
      org-export-with-toc nil
      org-export-with-section-numbers nil
      org-export-with-sub-superscripts nil
      org-html-table-default-attributes nil
      org-html-self-link-headlines t
      org-html-prefer-user-labels t
      org-html-validation-link nil)

(defun audit-heading-id (heading)
  (replace-regexp-in-string "[^a-z0-9]+" "-" (downcase heading)))

(defun audit-link (link desc info)
  ;; Keep Org's file::line and file::*Heading links usable on the flat site.
  (if (not (equal (org-element-property :type link) "file"))
      (org-html-link link desc info)
    (let* ((name (file-name-nondirectory (org-element-property :path link)))
           (page (if (string-suffix-p ".org" name) (downcase (file-name-base name)) name))
           (target (org-element-property :search-option link))
           (anchor (cond ((not target) "")
                         ((string-prefix-p "*" target)
                          (concat "#" (audit-heading-id (substring target 1))))
                         (t (concat "#L" target)))))
      (if (string-match-p "\\`[a-z0-9-]+\\.png\\'" name)
          (format "<a href=\"%s\"><img src=\"%s\" alt=\"%s\" loading=\"lazy\"></a>"
                  name name (xml-escape-string (or desc name)))
        (format "<a href=\"%s.html%s\">%s</a>" page anchor (or desc name))))))

(defun audit-example (block contents info)
  (let ((name (org-element-property :name block)))
    (unless (and name (string-match-p "\\`[a-z0-9-]+\\'" name))
      (error "A named example is required"))
    (format "<figure><a href=\"#%s\" aria-label=\"Link to excerpt\">#</a>%s</figure>"
            name (org-html-example-block block contents info))))

(org-export-define-derived-backend 'audit 'html
  :translate-alist '((link . audit-link) (example-block . audit-example)))

(let ((out (pop command-line-args-left)))
  (dolist (file command-line-args-left)
    (with-temp-buffer
      (insert-file-contents file)
      (org-mode)
      (org-map-entries
       (lambda ()
         (unless (org-entry-get nil "CUSTOM_ID")
           (org-entry-put nil "CUSTOM_ID"
                          (audit-heading-id (org-get-heading t t t t))))))
      (let ((body (org-export-as 'audit nil nil t)))
        (with-temp-file (expand-file-name (file-name-nondirectory file) out)
          (insert body))))))
(setq command-line-args-left nil)
