(() => {
  // ../esign_app/esign_app/public/js/timeline_button.js
  $(document).on("app_ready", function() {
    $.each(frappe.boot.user.can_read, function(i, doctype) {
      async function fetchPdfAsBase64(url) {
        try {
          const res = await fetch(url);
          console.log("Response from fetchPdfAsBase64 Function ::", res);
          const blob = await res.blob();
          console.log("Blob inside fetchPdfAsBase64 Function ::", blob);
          return await new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.readAsDataURL(blob);
            reader.onloadend = () => resolve(reader.result.split(",")[1]);
            reader.onerror = reject;
          });
        } catch (err) {
          console.error("PDF Fetch Error:", err);
          return null;
        }
      }
      const esign_settings = {
        onload(listview) {
          listview.page.add_inner_button(__("Send to eSign"), async () => {
            var _a, _b, _c;
            const selected_docs = listview.get_checked_items();
            if (!selected_docs.length) {
              frappe.msgprint({
                title: __("No Document Selected"),
                message: __("Please select at least one document."),
                indicator: "red"
              });
              return;
            }
            const docnames = selected_docs.map((d) => d.name);
            const doctype2 = listview.doctype;
            const user = frappe.session.user;
            const userDetails = await frappe.db.get_value("User", user, ["full_name", "email"]);
            const email = ((_a = userDetails == null ? void 0 : userDetails.message) == null ? void 0 : _a.email) || "No Email";
            const fullName = ((_b = userDetails == null ? void 0 : userDetails.message) == null ? void 0 : _b.full_name) || "Unknown User";
            let userEmailList = [];
            try {
              const res = await frappe.call({
                method: "frappe.client.get_list",
                args: {
                  doctype: "User",
                  filters: { enabled: 1 },
                  fields: ["email"],
                  limit_page_length: 1e3
                }
              });
              userEmailList = res.message.map((u) => u.email);
            } catch (e) {
              console.error("Failed to fetch user list:", e);
            }
            let templates = [];
            try {
              const response = await fetch(`/api/method/esign_app.api.get_templetes_for_doctype?user_mail=${email}&requesting_doctype=${doctype2}`);
              const data = await response.json();
              if (((_c = data.message) == null ? void 0 : _c.status) === 200 && Array.isArray(data.message.data)) {
                templates = data.message.data.map((t) => ({ label: t.templete_title.trim(), value: t.name.trim() }));
              }
            } catch (err) {
              console.error("Template Fetch Failed:", err);
            }
            const templateOptions = Object.fromEntries(templates.map((t) => [t.label, t.value]));
            let selectedComponentData = [];
            const dialog = new frappe.ui.Dialog({
              title: "Bulk Send to eSign",
              fields: [
                {
                  fieldname: "selected_docs",
                  fieldtype: "HTML",
                  label: "Documents",
                  options: `<ul style="font-family: monospace; padding-left: 20px;">
              ${docnames.map((n) => `<li>${n}</li>`).join("")}
            </ul>`
                },
                {
                  fieldname: "template_select",
                  label: "Select Template",
                  fieldtype: "Link",
                  options: "TempleteList",
                  reqd: 1,
                  get_query: () => ({
                    filters: {
                      name: ["in", Object.values(templateOptions)]
                    }
                  })
                },
                {
                  fieldname: "print_format",
                  label: "Print Format",
                  fieldtype: "Link",
                  options: "Print Format",
                  default: "Standard"
                },
                {
                  fieldname: "letterhead",
                  label: "Letter Head",
                  fieldtype: "Link",
                  options: "Letter Head",
                  default: "No Letterhead"
                },
                {
                  fieldname: "assignments",
                  label: "Component Assignments",
                  fieldtype: "Table",
                  cannot_add_rows: true,
                  depends_on: "eval:doc.template_select",
                  fields: [
                    {
                      fieldname: "component",
                      label: "Component",
                      fieldtype: "Data",
                      read_only: 1,
                      in_list_view: 1
                    },
                    {
                      fieldname: "email",
                      label: "Assign To",
                      fieldtype: "Data",
                      in_list_view: 1
                    }
                  ]
                }
              ],
              primary_action_label: "Send",
              primary_action: async (values) => {
                frappe.show_progress("Sending Documents", 0, docnames.length);
                let updatedComponentData = JSON.parse(JSON.stringify(selectedComponentData));
                const updatedAssignments = dialog.get_value("assignments");
                console.log("===> updatedAssignments:", updatedAssignments);
                console.log("===> updatedComponentData BEFORE:", updatedComponentData);
                updatedComponentData.forEach((comp) => {
                  const updated = updatedAssignments.find((row) => row.component.toLowerCase().trim() === comp.name.toLowerCase().trim());
                  if (updated && updated.email) {
                    comp.assign = [updated.email];
                  } else {
                    comp.assign = ["na"];
                    console.warn("Could not assign for component:", comp.name);
                  }
                });
                console.log("===> updatedComponentData AFTER:", updatedComponentData);
                const assigned_users = {};
                const seenEmails = {};
                updatedComponentData.forEach((comp) => {
                  if (Array.isArray(comp.assign)) {
                    comp.assign.forEach((email2) => {
                      if (email2 && !seenEmails[email2]) {
                        assigned_users[Object.keys(assigned_users).length] = {
                          email: email2,
                          status: "unseen"
                        };
                        seenEmails[email2] = true;
                      }
                    });
                  }
                });
                console.log("Assigned Users:", assigned_users);
                for (let i2 = 0; i2 < docnames.length; i2++) {
                  const docname = docnames[i2];
                  const noLetterhead = values.letterhead === "No Letterhead" ? 1 : 0;
                  const pdfUrl = `/api/method/frappe.utils.print_format.download_pdf?doctype=${doctype2}&name=${docname}&format=${values.print_format}&no_letterhead=${noLetterhead}&letterhead=${encodeURIComponent(values.letterhead)}&_lang=en`;
                  const pdfBase64 = await fetchPdfAsBase64(pdfUrl);
                  console.log("PDF Base64 for", docname, ":", pdfBase64);
                  console.log("Email for", docname, ":", email);
                  if (!pdfBase64)
                    continue;
                  console.log("After pdfBase64 fetch for");
                  console.log("+++++++++++>>", assigned_users);
                  await frappe.call({
                    method: "esign_app.api.create_updated_document",
                    args: {
                      custom_docname: docname,
                      selectedValue: values.template_select,
                      pdfBase64,
                      email,
                      updatedComponentData,
                      assigned_users
                    },
                    error: (e) => console.error("Failed for", docname, e)
                  });
                  frappe.show_progress("Sending Documents", i2 + 1, docnames.length);
                }
                frappe.hide_progress();
                frappe.msgprint("All documents submitted successfully.");
                dialog.hide();
              }
            });
            dialog.show();
            dialog.fields_dict.template_select.df.onchange = async () => {
              var _a2;
              const selectedTemplate = dialog.get_value("template_select");
              if (!selectedTemplate)
                return;
              try {
                const response = await frappe.call({
                  method: "frappe.client.get_value",
                  args: {
                    doctype: "TempleteList",
                    filters: { name: selectedTemplate },
                    fieldname: "templete_json_data"
                  }
                });
                const raw = (_a2 = response.message) == null ? void 0 : _a2.templete_json_data;
                if (raw) {
                  const parsed = JSON.parse(raw);
                  selectedComponentData = parsed;
                  const assignmentTable = dialog.fields_dict.assignments.grid;
                  assignmentTable.df.data = parsed.map((row) => {
                    var _a3;
                    return {
                      component: row.name,
                      email: ((_a3 = row.assign) == null ? void 0 : _a3[0]) || ""
                    };
                  });
                  assignmentTable.refresh();
                }
              } catch (err) {
                console.error("Failed to parse assignment template:", err);
              }
            };
          }).addClass("btn-warning");
        }
      };
      let merged_settings = esign_settings;
      const merge_settings = (v) => {
        const orig_onload = v.onload;
        return Object.assign({}, v, {
          onload(listview) {
            if (orig_onload)
              orig_onload.call(this, listview);
            esign_settings.onload.call(this, listview);
          }
        });
      };
      const existing = frappe.listview_settings[doctype];
      if (existing)
        merged_settings = merge_settings(existing);
      Object.defineProperty(frappe.listview_settings, doctype, {
        configurable: true,
        enumerable: true,
        get: () => merged_settings,
        set: (v) => {
          if (!v || v === merged_settings)
            return;
          merged_settings = merge_settings(v);
        }
      });
      let buttonAdded = false;
      frappe.ui.form.on(doctype, {
        refresh: function(frm) {
          var _a, _b;
          if (!frm.is_new()) {
            if (((_b = (_a = frm.footer) == null ? void 0 : _a.frm) == null ? void 0 : _b.timeline) && !buttonAdded) {
              let send_esign = async () => {
                var _a2, _b2, _c;
                let userEmailList = [];
                try {
                  const res = await frappe.call({
                    method: "frappe.client.get_list",
                    args: {
                      doctype: "User",
                      filters: { enabled: 1 },
                      fields: ["email"],
                      limit_page_length: 1e3
                    }
                  });
                  userEmailList = res.message.map((user2) => user2.email);
                } catch (e) {
                  console.error("Failed to fetch user emails:", e);
                }
                console.log("===", userEmailList);
                let user = frappe.session.user;
                let userDetails = await frappe.db.get_value("User", user, ["full_name", "email"]);
                let doctype2 = frm.doctype;
                let docname = frm.docname;
                let fullName = ((_a2 = userDetails == null ? void 0 : userDetails.message) == null ? void 0 : _a2.full_name) || "Unknown User";
                let email = ((_b2 = userDetails == null ? void 0 : userDetails.message) == null ? void 0 : _b2.email) || "No Email";
                let templates = [];
                try {
                  let response = await fetch(`/api/method/esign_app.api.get_templetes_for_doctype?user_mail=${email}&requesting_doctype=${doctype2}`);
                  let data = await response.json();
                  if (((_c = data.message) == null ? void 0 : _c.status) === 200 && Array.isArray(data.message.data)) {
                    templates = data.message.data.map((temp) => ({
                      label: temp.templete_title.trim(),
                      value: temp.name.trim()
                    }));
                  }
                } catch (error) {
                  console.error("Error fetching templates:", error);
                }
                let templateOptions = {};
                if (templates.length) {
                  templateOptions = Object.fromEntries(templates.map((t) => [t.label, t.value]));
                }
                let dialog = new frappe.ui.Dialog({
                  title: "Send to eSign",
                  fields: [
                    {
                      fieldname: "user_details",
                      label: "User Details",
                      fieldtype: "HTML",
                      options: `<div style="font-family: 'Arial'; font-size: 16px; line-height: 1.6; color: #333; background: #f9f9f9; padding: 15px 20px; border: 1px solid #ddd; border-radius: 10px; max-width: 400px; box-shadow: 0 2px 10px rgba(0,0,0,0.1);">
                                <p style="margin: 0 0 5px; font-weight: 600; font-size: 18px; color: #222;">${fullName}</p>
                                <p style="margin: 0; font-size: 14px; color: #555;">${email}</p>
                              </div><br/>`
                    },
                    {
                      fieldname: "custom_docname",
                      label: "Enter Name",
                      default: docname,
                      fieldtype: "Data",
                      reqd: 1
                    },
                    {
                      fieldname: "letterhead",
                      label: "Select Letter Head",
                      fieldtype: "Link",
                      options: "Letter Head",
                      default: frappe.defaults.get_default("letter_head") || "No Letterhead"
                    },
                    {
                      fieldname: "print_format",
                      label: "Select Print Format",
                      fieldtype: "Link",
                      options: "Print Format",
                      default: frappe.defaults.get_default("print_format") || "Standard",
                      get_query: function() {
                        return {
                          filters: { doc_type: cur_frm.doc.doctype }
                        };
                      }
                    },
                    {
                      fieldname: "template_select",
                      label: "Select Template",
                      fieldtype: "Link",
                      options: "TempleteList",
                      reqd: 1,
                      get_query() {
                        return {
                          filters: {
                            name: ["in", Object.values(templateOptions)]
                          }
                        };
                      }
                    },
                    {
                      fieldname: "assignments",
                      label: "Component Assignments",
                      fieldtype: "Table",
                      cannot_add_rows: true,
                      in_list_view: 0,
                      depends_on: "eval:doc.template_select",
                      fields: [
                        {
                          fieldname: "component",
                          label: "Component",
                          fieldtype: "Data",
                          read_only: 1,
                          in_list_view: 1
                        },
                        {
                          fieldname: "email",
                          label: "Assign To",
                          fieldtype: "Autocomplete",
                          options: userEmailList,
                          in_list_view: 1
                        }
                      ]
                    }
                  ],
                  secondary_action_label: "Assign & Send",
                  secondary_action: async () => {
                    frappe.show_alert({ message: "Processing...", indicator: "orange" });
                    try {
                      const templateSelected = dialog.get_value("template_select");
                      const printFormat = dialog.get_value("print_format") || "Standard";
                      const letterhead = dialog.get_value("letterhead") || "No Letterhead";
                      const customDocname = dialog.get_value("custom_docname");
                      const updatedAssignments = dialog.get_value("assignments");
                      let updatedComponentData = JSON.parse(JSON.stringify(dialog.componentData));
                      updatedComponentData.forEach((component) => {
                        const updated = updatedAssignments.find((row) => row.component === component.name);
                        if (updated) {
                          component.assign = updated.email ? [updated.email] : [];
                        }
                      });
                      const doctype3 = cur_frm.doc.doctype;
                      const docname2 = cur_frm.doc.name;
                      const noLetterhead = letterhead === "No Letterhead" ? 1 : 0;
                      const printFormatORG = printFormat || "Standard";
                      console.log("printFormat", printFormat, "noLetterhead", noLetterhead, "letterhead", letterhead);
                      const pdfUrl = `/api/method/frappe.utils.print_format.download_pdf?doctype=${doctype3}&name=${docname2}&format=${printFormatORG}&no_letterhead=${noLetterhead}&letterhead=${encodeURIComponent(letterhead)}&settings=%7B%7D&_lang=en`;
                      const fetchPdfBase64 = async (url) => {
                        try {
                          const response = await fetch(url);
                          const blob = await response.blob();
                          return new Promise((resolve, reject) => {
                            const reader = new FileReader();
                            reader.readAsDataURL(blob);
                            reader.onloadend = () => resolve(reader.result.split(",")[1]);
                            reader.onerror = (err) => reject(err);
                          });
                        } catch (err) {
                          console.error("Error fetching PDF:", err);
                          return null;
                        }
                      };
                      const pdfBase64 = await fetchPdfBase64(pdfUrl);
                      if (!pdfBase64) {
                        frappe.msgprint({
                          title: "Error",
                          message: "Failed to fetch and convert PDF!",
                          indicator: "red"
                        });
                        return;
                      }
                      console.log("email---====+++>", email);
                      frappe.call({
                        method: "esign_app.api.create_updated_document",
                        args: {
                          custom_docname: customDocname,
                          selectedValue: templateSelected,
                          pdfBase64,
                          email,
                          updatedComponentData
                        },
                        callback: function(response) {
                          var _a3, _b3;
                          if (((_a3 = response.message) == null ? void 0 : _a3.status) === 200) {
                            frappe.hide_progress();
                            frappe.msgprint({
                              title: "Success",
                              message: "Document Created Successfully!",
                              indicator: "green"
                            });
                          } else {
                            frappe.msgprint({
                              title: "Error",
                              message: ((_b3 = response.message) == null ? void 0 : _b3.error) || "Something went wrong!",
                              indicator: "red"
                            });
                          }
                        },
                        error: function(error) {
                          frappe.hide_progress();
                          frappe.msgprint({
                            title: "Error",
                            message: "Failed to create the document!",
                            indicator: "red"
                          });
                          console.error("API Call Failed:", error);
                        }
                      });
                      dialog.hide();
                    } catch (error) {
                      console.error("Error in secondary action submit:", error);
                      frappe.msgprint("Error submitting data.");
                    }
                  },
                  primary_action_label: "Save as Draft",
                  primary_action: async (values) => {
                    frappe.show_alert({ message: "Processing...", indicator: "orange" });
                    function getPDFUrl() {
                      let doctype3 = cur_frm.doc.doctype;
                      let docname2 = cur_frm.doc.name;
                      let printFormat = values.print_format || "Standard";
                      let letterhead = values.letterhead || "No Letterhead";
                      let noLetterhead = letterhead === "No Letterhead" ? 1 : 0;
                      return `/api/method/frappe.utils.print_format.download_pdf?doctype=${doctype3}&name=${docname2}&format=${printFormat}&no_letterhead=${noLetterhead}&letterhead=${encodeURIComponent(letterhead)}&settings=%7B%7D&_lang=en`;
                    }
                    let pdfBase64 = await async function fetchPdfBase64(url) {
                      try {
                        let response = await fetch(url);
                        let blob = await response.blob();
                        return new Promise((resolve, reject) => {
                          let reader = new FileReader();
                          reader.readAsDataURL(blob);
                          reader.onloadend = () => resolve(reader.result.split(",")[1]);
                          reader.onerror = (error) => reject(error);
                        });
                      } catch (error) {
                        console.error("Error fetching PDF:", error);
                        return null;
                      }
                    }(getPDFUrl());
                    if (!pdfBase64) {
                      frappe.msgprint({
                        title: "Error",
                        message: "Failed to fetch and convert PDF!",
                        indicator: "red"
                      });
                      return;
                    }
                    frappe.call({
                      method: "esign_app.api.fetch_and_print_data",
                      args: {
                        custom_docname: values.custom_docname,
                        selectedValue: values.template_select,
                        pdfBase64,
                        email,
                        assignments: values.assignments || []
                      },
                      callback: function(response) {
                        var _a3, _b3;
                        if (((_a3 = response.message) == null ? void 0 : _a3.status) === 200) {
                          frappe.hide_progress();
                          frappe.msgprint({
                            title: "Success",
                            message: "Document Created Successfully!",
                            indicator: "green"
                          });
                        } else {
                          frappe.msgprint({
                            title: "Error",
                            message: ((_b3 = response.message) == null ? void 0 : _b3.error) || "Something went wrong!",
                            indicator: "red"
                          });
                        }
                      },
                      error: function(error) {
                        frappe.hide_progress();
                        frappe.msgprint({
                          title: "Error",
                          message: "Failed to create the document!",
                          indicator: "red"
                        });
                        console.error("API Call Failed:", error);
                      }
                    });
                    dialog.hide();
                  }
                });
                dialog.show();
                dialog.fields_dict.template_select.df.onchange = async function() {
                  var _a3;
                  const selectedTemplate = dialog.get_value("template_select");
                  if (!selectedTemplate)
                    return;
                  try {
                    let response = await frappe.call({
                      method: "frappe.client.get_value",
                      args: {
                        doctype: "TempleteList",
                        filters: { name: selectedTemplate },
                        fieldname: "templete_json_data"
                      }
                    });
                    let templateData = (_a3 = response.message) == null ? void 0 : _a3.templete_json_data;
                    if (templateData) {
                      let parsed = JSON.parse(templateData);
                      console.log(parsed);
                      let assignmentTable = dialog.fields_dict.assignments.grid;
                      assignmentTable.df.data = [];
                      parsed.forEach((item) => {
                        var _a4;
                        assignmentTable.df.data.push({
                          component: item.name,
                          email: ((_a4 = item.assign) == null ? void 0 : _a4[0]) || ""
                        });
                      });
                      assignmentTable.refresh();
                      dialog.componentData = parsed;
                    }
                  } catch (error) {
                    console.error("Error fetching template data:", error);
                  }
                };
              };
              var timeline = frm.footer.frm.timeline;
              timeline.add_action_button(
                __("Send to Esign"),
                send_esign,
                "share",
                "btn-secondary send-raven-button"
              );
              buttonAdded = true;
            }
          }
        }
      });
    });
  });

  // ../esign_app/esign_app/public/js/global_listview.js
  console.log("\u{1F525} global_listview.js LOADED 4");
  frappe.listview_settings["*"] = {
    onload: function(listview) {
      frappe.model.with_doctype(listview.doctype, function() {
        const meta = frappe.get_meta(listview.doctype);
        if (meta.istable)
          return;
        listview.page.events.on("toggle_select", () => {
          inject_esign_action(listview);
        });
        inject_esign_action(listview);
      });
    }
  };
  function inject_esign_action(listview) {
    const already_added = listview.page.actions_menu.find('[data-label="Send to eSign"]').length;
    if (already_added)
      return;
    listview.page.add_actions_menu_item("Send to eSign", () => {
      const selected = listview.get_checked_items();
      if (!selected.length) {
        frappe.msgprint(__("Please select at least one item."));
        return;
      }
      show_esign_dialog(listview.doctype, selected);
    });
    console.log(`\u2705 'Send to eSign' injected for ${listview.doctype}`);
  }
  function show_esign_dialog(doctype, selected_docs) {
    const html = selected_docs.map((doc) => `<li>${doctype} - ${doc.name}</li>`).join("");
    const dialog = new frappe.ui.Dialog({
      title: "Send to eSign",
      fields: [
        {
          fieldtype: "HTML",
          fieldname: "doc_list_html"
        }
      ],
      primary_action_label: "Send",
      primary_action() {
        console.log("\u{1F4E6} eSign Payload:", {
          doctype,
          docs: selected_docs
        });
        dialog.hide();
      }
    });
    dialog.fields_dict.doc_list_html.$wrapper.html(`<ul>${html}</ul>`);
    dialog.show();
  }

  // ../esign_app/esign_app/public/js/esign.bundle.js
  $(document).on("app_ready", function() {
  });
})();
//# sourceMappingURL=esign.bundle.EJRTHWFH.js.map
