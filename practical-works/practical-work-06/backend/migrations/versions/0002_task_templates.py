"""task templates

Revision ID: 0002
Revises: 0001
Create Date: 2026-12-15
"""
import sqlalchemy as sa
from alembic import op

revision = "0002"
down_revision = "0001"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "task_templates",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("title", sa.String(length=255), nullable=False),
        sa.Column("description", sa.Text(), nullable=False, server_default=sa.text("''")),
        sa.Column("estimate_minutes", sa.Integer(), nullable=True),
        sa.Column("priority", sa.Integer(), nullable=False, server_default=sa.text("3")),
        sa.Column("energy_demand", sa.Integer(), nullable=False, server_default=sa.text("3")),
        sa.Column("tags", sa.JSON(), nullable=False, server_default=sa.text("'[]'")),
        sa.Column("created_at", sa.DateTime(), nullable=False, server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(), nullable=False, server_default=sa.func.now()),
    )
    op.create_index(
        "ix_task_templates_title_lower",
        "task_templates",
        [sa.text("lower(title)")],
        unique=True,
    )


def downgrade() -> None:
    op.drop_index("ix_task_templates_title_lower", table_name="task_templates")
    op.drop_table("task_templates")
