import { Avatar, Button, DatePicker, Form, Input, InputNumber, List, message, Modal, Popconfirm, Select, Space, Tag, Typography } from "antd";
import { DeleteOutlined, FilePdfOutlined, SearchOutlined } from "@ant-design/icons";
import { useEffect, useState } from "react";
import dayjs from "dayjs";
import { useTranslation } from "react-i18next";
import { apiClient } from "../api";
import { getItemTypeOptions } from "./item-types";
import AuthorsSelect from "./authors-select";
import FileSourceSelector from "./filesource-selector";

const { TextArea } = Input;

// OpenLibrary MARC/ISO language codes -> ISO 639-1 codes stored in the DB.
const OL_LANGUAGE_MAP = {
  chi: 'zh', zho: 'zh', eng: 'en', jpn: 'ja', ger: 'de', fre: 'fr',
  ita: 'it', spa: 'es', rus: 'ru', kor: 'ko', lat: 'la',
  dut: 'nl', por: 'pt', ara: 'ar',
};

/**
 * Shared bibliographic form used by BOTH the "edit item" modal and the
 * "upload PDF" modal, so the two dialogs expose exactly the same fields and
 * write the same values to the database.
 *
 * Upload mode:
 *   <BibItemEditForm form={uploadForm} item={null} topContent={<file picker/>}
 *                    showFileAttachments={false} requireAuthors
 *                    submitText={t("upload")} onSubmit={handleUploadPdf} />
 *
 * Edit mode:
 *   <BibItemEditForm item={item} onSubmit={handleUpdate} ... />
 */
export default function BibItemEditForm({
  item,
  form: formProp,
  onSubmit,
  onCancel,
  onDelete,
  topContent,
  authorsExtra,
  submitText,
  submitLoading = false,
  showFileAttachments = true,
  requireAuthors = false,
  maxHeight = '70vh',
}) {
  const { t } = useTranslation();
  // Keep an internal form for edit/create mode, but allow the upload modal to
  // pass its own instance (it also watches file/authors for previews).
  const [internalForm] = Form.useForm();
  const form = formProp || internalForm;

  // OpenLibrary lookup (available in both modes, at the title field).
  const [olResults, setOlResults] = useState([]);
  const [olLoading, setOlLoading] = useState(false);
  const [showOlModal, setShowOlModal] = useState(false);

  useEffect(() => {
    if (!item) return;
    form.setFieldsValue({
      item_type: item.item_type,
      title: item.title,
      authors: item.authors,
      abstract_note: item.abstract_note,
      publication: item.publication,
      date: item.date ? dayjs(item.date) : null,
      volume: item.volume,
      issue: item.issue,
      pages: item.pages,
      doi: item.doi,
      url: item.url,
      isbn: item.isbn,
      issn: item.issn,
      archive: item.archive,
      archive_location: item.archive_location,
      library_catalog: item.library_catalog,
      call_number: item.call_number,
      language: item.language,
      short_title: item.short_title,
      series: item.series,
      series_title: item.series_title,
      publisher: item.publisher,
      place: item.place,
      notes: item.notes,
      // Select mode="tags" expects an array (a comma-joined string used to
      // be passed here, which broke saving tags).
      tags: item.tags || [],
      related: item.related,
      // Array of storage-relative paths; picked with FileSourceSelector.
      file_attachments: item.file_attachments || [],
      extra: item.extra ? JSON.stringify(item.extra, null, 2) : '',
      dataset: item.dataset || '',
    });
  }, [item, form]);

  const handleFinish = (values) => {
    // Normalize values shared by the edit and upload paths:
    // - DatePicker -> "YYYY-MM-DD"
    // - tags -> string[]
    // - volume/issue -> strings (the DB columns are VARCHAR)
    // - extra -> object (stored in FileMetadata.extdata)
    const tags = Array.isArray(values.tags)
      ? values.tags.map((tag) => String(tag).trim()).filter(Boolean)
      : String(values.tags || '').split(',').map((tag) => tag.trim()).filter(Boolean);
    const formattedValues = {
      ...values,
      date: values.date ? values.date.format('YYYY-MM-DD') : null,
      volume: values.volume === undefined || values.volume === null ? null : String(values.volume),
      issue: values.issue === undefined || values.issue === null ? null : String(values.issue),
      tags,
      file_attachments: values.file_attachments || [],
      extra: values.extra && String(values.extra).trim() ? JSON.parse(values.extra) : {},
    };
    onSubmit(formattedValues);
  };

  const validateJson = (_, value) => {
    if (!value || !String(value).trim()) return Promise.resolve();
    try {
      JSON.parse(value);
      return Promise.resolve();
    } catch (e) {
      return Promise.reject(new Error(t("invalid_json") + ": " + e.message));
    }
  };

  // Query OpenLibrary with the current title and fill only fields the user
  // has not filled by hand, so a lookup never clobbers deliberate edits.
  const handleOpenLibrarySearch = async () => {
    const q = (form.getFieldValue('title') || '').trim();
    if (!q) {
      message.warning(t("please_enter_title_first"));
      return;
    }
    setOlLoading(true);
    try {
      const resp = await apiClient.searchOpenLibrary(q, 10);
      if (resp?.success) {
        setOlResults(resp.results || []);
        setShowOlModal(true);
        if (!(resp.results || []).length) {
          message.info(t("openlibrary_no_results"));
        }
      } else {
        message.error(resp?.message || t("openlibrary_search_failed"));
      }
    } catch (e) {
      message.error(t("openlibrary_search_failed") + ": " + e);
    } finally {
      setOlLoading(false);
    }
  };

  const applyOpenLibraryResult = (rec) => {
    const current = form.getFieldsValue();
    const values = {};
    const fillIfEmpty = (key, value) => {
      if (value === undefined || value === null || value === '') return;
      if (!current[key]) values[key] = value;
    };
    fillIfEmpty('title', [rec.title, rec.subtitle].filter(Boolean).join(': '));
    if (!current.authors?.length && rec.authors?.length) values.authors = rec.authors;
    fillIfEmpty('publisher', (rec.publishers || [])[0]);
    fillIfEmpty('place', (rec.publish_places || [])[0]);
    if (!current.date && rec.year) values.date = dayjs(`${rec.year}-01-01`);
    fillIfEmpty('isbn', rec.isbn13 || rec.isbn);
    fillIfEmpty('url', rec.ol_url);
    fillIfEmpty('language', OL_LANGUAGE_MAP[rec.language] || rec.language);
    form.setFieldsValue(values);
    setShowOlModal(false);
    message.success(t("openlibrary_record_filled"));
  };

  return (
    <>
    <Form
      form={form}
      layout="vertical"
      onFinish={handleFinish}
      style={{ maxHeight, overflowY: 'auto' }}
    >
      {topContent}
      <Form.Item
        name="title"
        label={t("title")}
        rules={[{ required: true, message: t("Please enter a title") }]}
        extra={
          <Space size="small" wrap>
            <Button
              size="small"
              icon={<SearchOutlined />}
              loading={olLoading}
              onClick={handleOpenLibrarySearch}
            >
              {t("openlibrary_search")}
            </Button>
            <span>{t("openlibrary_search_hint")}</span>
          </Space>
        }
      >
        <Input placeholder={t("e_g_the_art_of_computer_programming")} />
      </Form.Item>

      <Form.Item
        name="authors"
        label={t("author")}
        rules={requireAuthors ? [{ required: true, message: t("please_enter_authors") }] : undefined}
        extra={authorsExtra}
      >
        <AuthorsSelect placeholder={t("authors")} />
      </Form.Item>

      <Form.Item
        name="item_type"
        label={t("item_type")}
      >
        <Select
          placeholder={t("e_g_book_journalarticle")}
          options={getItemTypeOptions(t)}
          showSearch
          filterOption={(input, option) =>
            (option?.label ?? '').toLowerCase().includes(input.toLowerCase())
            || String(option?.value ?? '').toLowerCase().includes(input.toLowerCase())
          }
        />
      </Form.Item>

      <Form.Item
        name="publication"
        label={t("publication")}
      >
        <Input placeholder={t("e_g_addison_wesley")} />
      </Form.Item>

      <Form.Item
        name="date"
        label={t("date")}
      >
        <DatePicker
          placeholder={t("e_g_2011_03_04")}
          style={{ width: '100%' }}
          format="YYYY-MM-DD"
        />
      </Form.Item>

      <Form.Item
        name="doi"
        label={t("doi")}
      >
        <Input placeholder={t("e_g_10_1002_9781118175324")} />
      </Form.Item>

      <Form.Item
        name="url"
        label={t("url")}
      >
        <Input placeholder={t("e_g_https_example_com")} />
      </Form.Item>

      <Form.Item
        name="isbn"
        label={t("isbn")}
      >
        <Input placeholder={t("e_g_978_0201896831")} />
      </Form.Item>

      <Form.Item
        name="issn"
        label={t("issn")}
      >
        <Input placeholder={t("e_g_1234_5678")} />
      </Form.Item>

      <Form.Item
        name="volume"
        label={t("volume")}
      >
        <InputNumber placeholder={t("e_g_1")} style={{ width: '100%' }} />
      </Form.Item>

      <Form.Item
        name="issue"
        label={t("issue")}
      >
        <InputNumber placeholder={t("e_g_1")} style={{ width: '100%' }} />
      </Form.Item>

      <Form.Item
        name="pages"
        label={t("pages")}
      >
        <Input placeholder={t("e_g_1_100")} />
      </Form.Item>

      <Form.Item
        name="abstract_note"
        label={t("abstract_note")}
      >
        <TextArea rows={3} placeholder={t("Enter abstract...")} />
      </Form.Item>

      <Form.Item
        name="notes"
        label={t("notes")}
      >
        <TextArea rows={2} placeholder={t("Enter notes...")} />
      </Form.Item>

      <Form.Item
        name="tags"
        label={t("tags")}
      >
        <Select
          mode="tags"
          placeholder={t("authors")}
          options={[]}
        />
      </Form.Item>

      <Form.Item
        name="series"
        label={t("series")}
      >
        <Input placeholder={t("e_g_the_art_of_computer_programming")} />
      </Form.Item>

      <Form.Item
        name="series_title"
        label={t("series_title")}
      >
        <Input placeholder={t("e_g_fundamentals")} />
      </Form.Item>

      <Form.Item
        name="publisher"
        label={t("publisher")}
      >
        <Input placeholder={t("e_g_addison_wesley")} />
      </Form.Item>

      <Form.Item
        name="place"
        label={t("place")}
      >
        <Input placeholder={t("e_g_reading_massachusetts")} />
      </Form.Item>

      <Form.Item
        name="archive"
        label={t("archive")}
      >
        <Input placeholder={t("e_g_library_of_congress")} />
      </Form.Item>

      <Form.Item
        name="archive_location"
        label={t("archive_location")}
      >
        <Input placeholder={t("e_g_box_1_folder_2")} />
      </Form.Item>

      <Form.Item
        name="library_catalog"
        label={t("library_catalog")}
      >
        <Input placeholder={t("e_g_worldcat")} />
      </Form.Item>

      <Form.Item
        name="call_number"
        label={t("call_number")}
      >
        <Input placeholder={t("e_g_dc123_456")} />
      </Form.Item>

      <Form.Item
        name="language"
        label={t("language")}
      >
        <Input placeholder={t("e_g_en")} />
      </Form.Item>

      <Form.Item
        name="short_title"
        label={t("short_title")}
      >
        <Input placeholder={t("e_g_tocp")} />
      </Form.Item>

      <Form.Item
        name="dataset"
        label={t("dataset")}
      >
        <Input placeholder={t("Enter dataset name...")} />
      </Form.Item>

      <Form.Item
        name="related"
        label={t("related")}
      >
        <TextArea rows={2} placeholder={t("Enter related items...")} />
      </Form.Item>

      {showFileAttachments && (
        <Form.Item
          name="file_attachments"
          label={t("file_attachments")}
        >
          <FileSourceSelector multiple />
        </Form.Item>
      )}

      <Form.Item
        name="extra"
        label={t("extra")}
        rules={[{ validator: validateJson }]}
      >
        <TextArea rows={3} placeholder={t("Enter extra data as JSON...")} />
      </Form.Item>

      <Form.Item>
        <Space>
          <Button type="primary" htmlType="submit" loading={submitLoading}>
            {submitText || t("save")}
          </Button>
          <Button onClick={onCancel}>
            {t("cancel")}
          </Button>
          {item && onDelete && (
            <Popconfirm
              title={t("Are you sure you want to delete this item?")}
              onConfirm={() => onDelete(item.id)}
              okText={t("confirm")}
              cancelText={t("cancel")}
            >
              <Button danger icon={<DeleteOutlined />}>
                {t("delete")}
              </Button>
            </Popconfirm>
          )}
        </Space>
      </Form.Item>
    </Form>

    {/* OpenLibrary result picker, shared by the edit and upload dialogs */}
    <Modal
      title={t("openlibrary_pick_record")}
      open={showOlModal}
      onCancel={() => setShowOlModal(false)}
      footer={null}
      width={720}
    >
      <Typography.Paragraph type="secondary" style={{ marginBottom: 12 }}>
        {t("openlibrary_pick_hint")}
      </Typography.Paragraph>
      <List
        dataSource={olResults}
        style={{ maxHeight: "60vh", overflowY: "auto" }}
        locale={{ emptyText: t("openlibrary_no_results") }}
        renderItem={(rec) => (
          <List.Item
            key={rec.ol_url || rec.title}
            style={{ cursor: "pointer" }}
            onClick={() => applyOpenLibraryResult(rec)}
            actions={[
              <Button
                key="fill"
                type="link"
                size="small"
                onClick={() => applyOpenLibraryResult(rec)}
              >
                {t("openlibrary_fill_fields")}
              </Button>,
            ]}
          >
            <List.Item.Meta
              avatar={
                rec.cover_url ? (
                  <Avatar src={rec.cover_url} shape="square" alt="" />
                ) : (
                  <FilePdfOutlined style={{ fontSize: 24 }} />
                )
              }
              title={
                <span>
                  {rec.title}
                  {rec.subtitle ? `: ${rec.subtitle}` : ""}
                  {rec.year ? <Tag style={{ marginLeft: 8 }}>{rec.year}</Tag> : null}
                </span>
              }
              description={
                <span>
                  {(rec.authors || []).join(" · ")}
                  {(rec.publishers || []).length ? ` — ${(rec.publishers || [])[0]}` : ""}
                  {rec.isbn13 || rec.isbn ? ` · ISBN ${rec.isbn13 || rec.isbn}` : ""}
                  {rec.pages ? ` · ${rec.pages} ${t("pages")}` : ""}
                </span>
              }
            />
          </List.Item>
        )}
      />
    </Modal>
    </>
  );
}
