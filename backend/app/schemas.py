from pydantic import BaseModel
from typing import List, Optional, Any, Dict
from datetime import datetime

# ==================== Phase 1 Schemas ====================

# Request schema for /connect-db
class DBConnectionRequest(BaseModel):
    host: str
    port: int = 5432
    database: str
    username: str
    password: str

# Response schema for /connect-db
class DBConnectionResponse(BaseModel):
    success: bool
    message: str
    database: str

# Response schema for /tables
class TablesResponse(BaseModel):
    tables: List[str]

# Sub-schema for column metadata
class ColumnMetadata(BaseModel):
    column_name: str
    data_type: str
    is_nullable: str

# Response schema for /tables/{table_name}/columns
class ColumnsResponse(BaseModel):
    table_name: str
    columns: List[ColumnMetadata]


# ==================== Phase 2 Schemas ====================

# Request schema for creating a metric
class MetricCreate(BaseModel):
    name: str
    table_name: str
    column_name: Optional[str] = None  # None is fine for COUNT
    operation: str                      # COUNT, SUM, AVG
    condition: Optional[str] = None     # Optional SQL WHERE condition (e.g. "total_amount > 100")

# Request schema for creating/updating a rule
class AlertRuleCreate(BaseModel):
    rule_type: str                      # ABOVE, BELOW, CHANGED
    threshold_value: Optional[float] = None  # Not required for CHANGED rules

# Response schema for an alert rule
class AlertRuleResponse(BaseModel):
    id: int
    metric_id: int
    rule_type: str
    threshold_value: Optional[float] = None
    is_active: bool
    created_at: datetime

    class Config:
        from_attributes = True

# Response schema for a metric
class MetricResponse(BaseModel):
    id: int
    name: str
    table_name: str
    column_name: Optional[str] = None
    operation: str
    condition: Optional[str] = None
    current_value: Optional[float] = None
    error_message: Optional[str] = None
    created_at: datetime
    rules: List[AlertRuleResponse] = []

    class Config:
        from_attributes = True

# Response schema for a triggered alert
class AlertResponse(BaseModel):
    id: int
    metric_id: int
    alert_rule_id: int
    trigger_value: float
    message: str
    is_cleared: bool
    created_at: datetime
    table_name: Optional[str] = None
    metric_name: Optional[str] = None
    operation: Optional[str] = None
    column_name: Optional[str] = None
    condition: Optional[str] = None
    rule_type: Optional[str] = None
    threshold_value: Optional[float] = None

    class Config:
        from_attributes = True

# Dashboard Response mapping
class DashboardResponse(BaseModel):
    connected_db: Optional[str] = None
    metrics: List[MetricResponse]
    active_alerts: List[AlertResponse]

# Request schema for testing (editing target DB)
class TestDBUpdateRequest(BaseModel):
    table_name: str
    primary_key_column: str = "id"       # Defaults to id (e.g., region_id, customer_id, etc.)
    primary_key_value: Any
    column_name: str
    new_value: Any

# ==================== Table Editor & Creation Schemas ====================

class ColumnDefinition(BaseModel):
    column_name: str
    data_type: str
    is_primary_key: bool = False
    is_nullable: bool = True

class CreateTableRequest(BaseModel):
    table_name: str
    columns: List[ColumnDefinition]

class AddRowRequest(BaseModel):
    row_data: Dict[str, Any]

class DeleteRowRequest(BaseModel):
    primary_key_column: str
    primary_key_value: Any
