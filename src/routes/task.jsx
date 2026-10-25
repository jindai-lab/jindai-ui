import {
  CheckCircleOutlined,
  ClockCircleOutlined,
  CloseCircleOutlined,
  DeleteOutlined,
  EditOutlined,
  PauseCircleOutlined,
  PlayCircleOutlined,
  PlusOutlined,
  SyncOutlined
} from "@ant-design/icons";
import {
  Alert,
  Button,
  Card,
  Col,
  Empty,
  Form,
  message,
  Modal,
  Row,
  Select,
  Space,
  Spin,
  Statistic,
  Table,
  Tag,
} from "antd";
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { apiClient } from "../api.js";
import ParamPanel from "../components/param-panel.jsx";
import { useWorkerStats } from "../components/ws-workerstats.jsx";

import { JobsList } from "../components/jobs-list.jsx";
import { useTranslation } from "react-i18next";



// 常驻 PDF 导入 supervisor 状态卡（jindai/import_worker.py 的 /import/ API）
const ImportStatusCard = () => {
  const { t } = useTranslation();
  const [st, setSt] = useState(null);
  const [err, setErr] = useState(false);

  const load = async () => {
    try {
      const data = await apiClient.importStatus();
      setSt(data);
      setErr(false);
    } catch (e) {
      setErr(true);
    }
  };

  useEffect(() => {
    load();
    const id = setInterval(load, 10000);
    return () => clearInterval(id);
  }, []);

  const sup = st?.supervisor || {};
  const eng = st?.engine;
  const pend = st?.pending || {};
  const running = !!sup.running;

  return (
    <Card
      title={t("import_status")}
      extra={
        <Button
          onClick={async () => {
            await apiClient.importPause();
            load();
          }}
          icon={<PauseCircleOutlined />}
        >
          {running ? t("import_pause_hint") : t("import_resume_hint")}
        </Button>
      }
      style={{ background: "var(--panel-bg)", color: "var(--text)", borderColor: "var(--border)", marginBottom: 16 }}
    >
      {err && <Alert type="warning" showIcon message={t("import_status_error")} style={{ marginBottom: 8 }} />}
      {!st && !err && t("loading")}
      {st && (
        <>
          <Row gutter={16}>
            <Col span={6}>
              <Card variant="soft" color="primary">
                <Statistic
                  title={t("import_state")}
                  value={running ? t("import_running") : (sup.external_importer_holds_lock ? t("import_external") : t("import_idle"))}
                  prefix={<SyncOutlined spin={running} style={{ color: "#1890ff" }} />}
                  styles={{ value: { color: "#1890ff" } }}
                />
              </Card>
            </Col>
            <Col span={6}>
              <Card variant="soft" color="warning">
                <Statistic
                  title={t("import_pending")}
                  value={pend.total ?? "-"}
                  prefix={<ClockCircleOutlined style={{ color: "#faad14" }} />}
                  styles={{ value: { color: "#faad14" } }}
                />
              </Card>
            </Col>
            <Col span={6}>
              <Card variant="soft" color="success">
                <Statistic
                  title={`${t("import_round")} #${sup.round ?? 0}`}
                  value={eng ? `${eng.files ?? 0} / ${eng.total ?? "-"}` : "-"}
                  prefix={<PlayCircleOutlined style={{ color: "#52c41a" }} />}
                  styles={{ value: { color: "#52c41a" } }}
                />
              </Card>
            </Col>
            <Col span={6}>
              <Card variant="soft" color="error">
                <Statistic title={t("import_crash_streak")} value={sup.crash_streak ?? 0} prefix={<CloseCircleOutlined style={{ color: "#f5222d" }} />} styles={{ value: { color: "#f5222d" } }} />
              </Card>
            </Col>
          </Row>
          <Row style={{ marginTop: 8 }} gutter={16}>
            <Col span={8}>
              <Statistic
                title={t("import_files_done")}
                value={eng?.files ?? "-"}
                styles={{ value: { color: "#52c41a" } }}
              />
            </Col>
            <Col span={8}>
              <Statistic
                title={t("import_files_failed")}
                value={eng?.failed ?? "-"}
                styles={{ value: { color: "#f5222d" } }}
              />
            </Col>
            <Col span={8}>
              <Statistic
                title={t("import_paragraphs_saved")}
                value={eng?.saved ?? "-"}
                styles={{ value: { color: "#1890ff" } }}
              />
            </Col>
          </Row>
          {eng?.inflight?.length > 0 && (
            <div style={{ marginTop: 8, fontSize: 12, opacity: 0.8 }}>
              {t("import_inflight")}：
              {eng.inflight.map((f) => (
                <div key={f} style={{ wordBreak: "break-all" }}>{f}</div>
              ))}
            </div>
          )}
          {sup.last_exit && (
            <div style={{ marginTop: 8, fontSize: 12, opacity: 0.7 }}>
              {t("import_last_exit")}: rc={sup.last_exit.rc}
              {typeof sup.last_exit.files_processed !== "undefined" &&
                ` · ${t("import_files_done")} ${sup.last_exit.files_processed}`}
              {typeof sup.last_exit.blacklisted_now !== "undefined" &&
                sup.last_exit.blacklisted_now > 0 &&
                ` · ${t("import_blacklisted")} +${sup.last_exit.blacklisted_now}`}
            </div>
          )}
          {sup.defer_file_exists && (
            <div style={{ marginTop: 4, fontSize: 12, opacity: 0.7 }}>
              {t("import_defer_active")}
            </div>
          )}
        </>
      )}
    </Card>
  );
};

// 数据库taskdbo列表展示组件
const TaskDboList = () => {
  const { t } = useTranslation();
  // 状态管理：任务列表、加载中、请求异常
  const [taskList, setTaskList] = useState([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState("");

  const navigate = useNavigate();

  // 从数据库/后端接口 获取taskdbo数据
  const getTaskDboData = async () => {
    const { results } = (await apiClient.listTaskDbos()) || { results: [] };
    setTaskList(results);
    setLoading(false);
  };

  const runTask = async (task_id) => {
    const jobId = await apiClient.workerSubmitTask('custom', { task_id });
    console.log(jobId);
    message.info(t("task_created", { jobId }));
  };

  const deleteTask = (task_id) => {
    Modal.confirm({
      title: t("delete_task_confirm_title"),
      content: t("delete_task_confirm_content", { taskId: task_id }),
      okText: t("confirm"),
      cancelText: t("cancel"),
      okButtonProps: { danger: true },
      onOk: async () => {
        await apiClient.TaskDboDelete(task_id);
        message.success(t("task_deleted", { taskId: task_id }));
        getTaskDboData();
      },
    });
  };

  // 组件挂载时加载数据，空数组依赖仅执行一次
  useEffect(() => {
    getTaskDboData();
  }, []);

  // 表格列配置 - 完全适配taskdbo数据库表字段
  const tableColumns = [
    {
      title: t("task_name"),
      dataIndex: "name",
      key: "name",
      width: 200,
    },
    {
      title: t("concurrency"),
      dataIndex: "concurrent",
      key: "concurrent",
      width: 100,
      align: "center",
      render: (num) => <span style={{ color: "#165DFF" }}>{num}</span>,
    },
    {
      title: t("last_execution_time"),
      dataIndex: "last_run_time",
      key: "last_run_time",
      width: 200,
      render: (time) => (
        <Space>
          <ClockCircleOutlined />
          <span>{time || t("no_execution_records")}</span>
        </Space>
      ),
    },
    {
      title: t("resume_next"),
      dataIndex: "resume_next",
      key: "resume_next",
      width: 120,
      align: "center",
      render: (isResume) =>
        isResume ? (
          <Tag color="processing">{t("yes")}</Tag>
        ) : (
          <Tag color="gray">{t("no")}</Tag>
        ),
    },
    {
      title: t("action"),
      key: "operation",
      render: (record) => {
        return (
          <>
            <Button
              size="small"
              icon={<EditOutlined />}
              onClick={() => navigate(`/tasks/${record.id}`)}
            >
              {t("edit")}
            </Button>
            <Button
              size="small"
              icon={<PlayCircleOutlined />}
              onClick={() => runTask(record.id)}
            >
              {t("run")}
            </Button>
            <Button
              size="small"
              icon={<DeleteOutlined />}
              onClick={() => deleteTask(record.id)}
              danger
            >
              {t("delete")}
            </Button>
          </>
        );
      },
    },
  ];

  return (
    <div
      style={{
        padding: "20px",
        background: "var(--panel-bg)",
        minHeight: "calc(100vh - 120px)",
        color: "var(--text)",
      }}
    >
      {/* 加载中状态 */}
      <Spin spinning={loading} tip={t("loading_task_data_from_database")}>
        {/* 异常提示 */}
        {errorMsg && (
          <Alert
            message={errorMsg}
            type="error"
            showIcon
            style={{ marginBottom: 16 }}
          />
        )}

        {/* 核心表格展示 */}
        <Table
          columns={tableColumns}
          dataSource={taskList}
          rowKey="id"
          bordered
          pagination={{
            pageSize: 10,
            showSizeChanger: true,
              showTotal: (total) => t("total_tasks", { total }),
          }}
          scroll={{ x: "max-content" }}
          // 空数据兜底
          locale={{ emptyText: <Empty description={t("no_task_data")} /> }}
        />
      </Spin>
    </div>
  );
};

export default function TaskPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [embeddingsStats, setEmbeddingsStats] = useState({});
  const [taskTypes, setTaskTypes] = useState({});
  const [activeTaskType, setActiveTaskType] = useState('');
  const [activeTaskParams, setActiveTaskParams] = useState({});

  const { stats, startWorkerStats, stopWorkerStats } = useWorkerStats();

  const refreshEmbeddingsCount = async () => {
    const tasks = await apiClient.workerRegisteredTasks();
    setTaskTypes(tasks);
    const res = await apiClient.embeddingStats();
    if (res) {
      setEmbeddingsStats(res);
    }
  };

  useEffect(() => {
    refreshEmbeddingsCount();
    startWorkerStats();
    const handleVisibilityChange = () => {
      if (document.hidden) {
        stopWorkerStats();
      } else {
        startWorkerStats();
        refreshEmbeddingsCount();
      }
    };

    // document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      stopWorkerStats();
      // document.removeEventListener('visibilitychange', handleVisibilityChange);
    }
  }, []);

  const clearTasks = () => {
    Modal.confirm({
      title: t("clear_all_tasks_confirm_title"),
      content: t("clear_all_tasks_confirm_content"),
      okText: t("confirm"),
      cancelText: t("cancel"),
      okButtonProps: { danger: true },
      onOk: async () => {
        await apiClient.workerClearJobs();
        message.success(t("tasks_cleared"));
      },
    });
  };

  const createTask = async () => {
    const task = await apiClient.createTaskDbo({ name: t("new_task") });
    if (task?.id) {
      message.success(t("task_created_success"));
      navigate(`/tasks/${task.id}`);
    }
  };

  return (
    <>
      <Card
        title={t("task_run_status")}
        extra={
          <>
            <Button onClick={clearTasks} danger icon={<DeleteOutlined />}>
              {t("clear_tasks")}
            </Button>
          </>
        }
        style={{
          background: "var(--panel-bg)",
          color: "var(--text)",
          borderColor: "var(--border)",
          marginBottom: 16,
        }}
      >
        {typeof stats.processing === "undefined" && t("loading")}
        {typeof stats.processing !== "undefined" && (
          <>
            <Row gutter={16}>
              <Col span={6}>
                <Card variant="soft" color="warning">
                  <Statistic
                    title={t("status_queued")}
                    value={stats.queued}
                    prefix={<ClockCircleOutlined />}
                    styles={{ content: { color: "#faad14" } }}
                  />
                </Card>
              </Col>
              <Col span={6}>
                <Card variant="soft" color="primary">
                  <Statistic
                    title={t("status_running")}
                    value={stats.processing}
                    prefix={<SyncOutlined />}
                    styles={{ content: { color: "#1890ff" } }}
                  />
                </Card>
              </Col>
              <Col span={6}>
                <Card variant="soft" color="success">
                  <Statistic
                    title={t("status_completed")}
                    value={stats.success}
                    prefix={<CheckCircleOutlined />}
                    styles={{ content: { color: "#52c41a" } }}
                  />
                </Card>
              </Col>
              <Col span={6}>
                <Card variant="soft" color="error">
                  <Statistic
                    title={t("status_failed")}
                    value={stats.failed}
                    prefix={<CloseCircleOutlined />}
                    styles={{ content: { color: "#f5222d" } }}
                  />
                </Card>
              </Col>
            </Row>
          </>
        )}
        <Row style={{marginTop: '1rem'}}>
          <JobsList jobs={stats.results || []} />
        </Row>
      </Card>
      <Card
        title={t("task_list")}
        extra={
          <Button type="primary" icon={<PlusOutlined />} onClick={createTask}>
            {t("new_task")}
          </Button>
        }
        style={{ background: "var(--panel-bg)", color: "var(--text)", borderColor: "var(--border)", marginBottom: 16 }}
      >
        <Row>
          <TaskDboList />
        </Row>
      </Card>
      <ImportStatusCard />
      <Card title={t("maintenance_tasks")} style={{ background: "var(--panel-bg)", color: "var(--text)", borderColor: "var(--border)", marginBottom: 16 }}>
        <Row>{t("embeddings_info", { finished: embeddingsStats.finished, queued: embeddingsStats.queued })}</Row>
        <Form>
          <Form.Item label={t("task_type")}>
            <Select style={{ width: 200 }} options={Object.keys(taskTypes).filter(name => name != 'custom').map(name => {
              return { value: name, display: name }
            })} onChange={(val) => setActiveTaskType(val)}></Select>
          </Form.Item>
          {activeTaskType && taskTypes[activeTaskType] && (
            <ParamPanel scheme={taskTypes[activeTaskType]} value={activeTaskParams} onChange={setActiveTaskParams} />
          )}
          <Button type="primary" onClick={async () => {
            if (activeTaskType) {
              const jobId = await apiClient.workerSubmitTask(activeTaskType, activeTaskParams);
              message.info(t("maintenance_task_created", { jobId }))
            }
          }}>{t("run")}</Button>
        </Form>
      </Card>
      <div style={{ paddingBottom: 50 }}></div>
    </>
  );
}