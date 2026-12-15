"""initial schema

Revision ID: 0001
Revises:
Create Date: 2026-12-01
"""
import sqlalchemy as sa
from alembic import op

revision = "0001"
down_revision = None
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "notes",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("title", sa.String(length=255), nullable=False),
        sa.Column("content", sa.Text(), nullable=False, server_default=sa.text("''")),
        sa.Column("folder", sa.String(length=255), nullable=True),
        sa.Column("is_daily", sa.Boolean(), nullable=False, server_default=sa.text("0")),
        sa.Column("daily_date", sa.Date(), nullable=True),
        sa.Column("created_at", sa.DateTime(), nullable=False, server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(), nullable=False, server_default=sa.func.now()),
    )
    op.create_index("ix_notes_title_lower", "notes", [sa.text("lower(title)")], unique=True)
    op.create_index("ix_notes_daily_date", "notes", ["daily_date"])

    op.create_table(
        "tasks",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("title", sa.String(length=255), nullable=False),
        sa.Column("description", sa.Text(), nullable=False, server_default=sa.text("''")),
        sa.Column("status", sa.String(length=16), nullable=False, server_default=sa.text("'todo'")),
        sa.Column("planned_date", sa.Date(), nullable=True),
        sa.Column("due_date", sa.Date(), nullable=True),
        sa.Column("estimate_minutes", sa.Integer(), nullable=True),
        sa.Column("priority", sa.Integer(), nullable=False, server_default=sa.text("3")),
        sa.Column("energy_demand", sa.Integer(), nullable=False, server_default=sa.text("3")),
        sa.Column("priority_score", sa.Float(), nullable=False, server_default=sa.text("0")),
        sa.Column("postpone_count", sa.Integer(), nullable=False, server_default=sa.text("0")),
        sa.Column("last_postpone_reason", sa.Text(), nullable=True),
        sa.Column("completed_at", sa.DateTime(), nullable=True),
        sa.Column("created_at", sa.DateTime(), nullable=False, server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(), nullable=False, server_default=sa.func.now()),
    )
    op.create_index("ix_tasks_status", "tasks", ["status"])
    op.create_index("ix_tasks_planned_date", "tasks", ["planned_date"])

    op.create_table(
        "tags",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("name", sa.String(length=64), nullable=False),
    )
    op.create_index("ix_tags_name_lower", "tags", [sa.text("lower(name)")], unique=True)

    op.create_table(
        "note_tags",
        sa.Column("note_id", sa.Integer(), sa.ForeignKey("notes.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("tag_id", sa.Integer(), sa.ForeignKey("tags.id", ondelete="CASCADE"), primary_key=True),
    )
    op.create_table(
        "task_tags",
        sa.Column("task_id", sa.Integer(), sa.ForeignKey("tasks.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("tag_id", sa.Integer(), sa.ForeignKey("tags.id", ondelete="CASCADE"), primary_key=True),
    )

    op.create_table(
        "links",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("source_type", sa.String(length=8), nullable=False),
        sa.Column("source_id", sa.Integer(), nullable=False),
        sa.Column("target_type", sa.String(length=8), nullable=False),
        sa.Column("target_id", sa.Integer(), nullable=False),
        sa.Column("created_at", sa.DateTime(), nullable=False, server_default=sa.func.now()),
        sa.UniqueConstraint("source_type", "source_id", "target_type", "target_id", name="uq_links_pair"),
    )
    op.create_index("ix_links_source", "links", ["source_type", "source_id"])
    op.create_index("ix_links_target", "links", ["target_type", "target_id"])

    op.create_table(
        "task_logs",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("task_id", sa.Integer(), sa.ForeignKey("tasks.id", ondelete="CASCADE"), nullable=False),
        sa.Column("event", sa.String(length=32), nullable=False),
        sa.Column("at", sa.DateTime(), nullable=False, server_default=sa.func.now()),
        sa.Column("payload", sa.Text(), nullable=False, server_default=sa.text("'{}'")),
    )
    op.create_index("ix_task_logs_task", "task_logs", ["task_id"])


def downgrade() -> None:
    op.drop_index("ix_task_logs_task", table_name="task_logs")
    op.drop_table("task_logs")
    op.drop_index("ix_links_target", table_name="links")
    op.drop_index("ix_links_source", table_name="links")
    op.drop_table("links")
    op.drop_table("task_tags")
    op.drop_table("note_tags")
    op.drop_index("ix_tags_name_lower", table_name="tags")
    op.drop_table("tags")
    op.drop_index("ix_tasks_planned_date", table_name="tasks")
    op.drop_index("ix_tasks_status", table_name="tasks")
    op.drop_table("tasks")
    op.drop_index("ix_notes_daily_date", table_name="notes")
    op.drop_index("ix_notes_title_lower", table_name="notes")
    op.drop_table("notes")
