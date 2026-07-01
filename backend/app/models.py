from sqlalchemy import Column, Integer, String, Float, Boolean, DateTime, ForeignKey
from sqlalchemy.orm import relationship
import datetime
from app.core.internal_db import InternalBase

class Metric(InternalBase):
    __tablename__ = "metrics"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String, nullable=False)
    table_name = Column(String, nullable=False)
    column_name = Column(String, nullable=True)  # Can be null for COUNT(*)
    operation = Column(String, nullable=False)    # COUNT, SUM, AVG
    condition = Column(String, nullable=True)      # Optional custom SQL WHERE clause
    current_value = Column(Float, nullable=True)
    error_message = Column(String, nullable=True)  # Store database evaluation errors
    created_at = Column(DateTime, default=datetime.datetime.utcnow)

    # Relationships
    rules = relationship("AlertRule", back_populates="metric", cascade="all, delete-orphan")
    alerts = relationship("Alert", back_populates="metric", cascade="all, delete-orphan")
    history = relationship("MetricHistory", back_populates="metric", cascade="all, delete-orphan")

class ConnectionSetting(InternalBase):
    __tablename__ = "connection_settings"

    id = Column(Integer, primary_key=True, index=True)
    host = Column(String, nullable=False)
    port = Column(Integer, default=5432)
    database = Column(String, nullable=False)
    username = Column(String, nullable=False)
    password = Column(String, nullable=False)
    is_active = Column(Boolean, default=True)
    created_at = Column(DateTime, default=datetime.datetime.utcnow)

class AlertRule(InternalBase):
    __tablename__ = "alert_rules"

    id = Column(Integer, primary_key=True, index=True)
    metric_id = Column(Integer, ForeignKey("metrics.id", ondelete="CASCADE"), nullable=False)
    rule_type = Column(String, nullable=False)          # ABOVE, BELOW, CHANGED
    threshold_value = Column(Float, nullable=True)      # Optional (not used for 'CHANGED' rules)
    is_active = Column(Boolean, default=True)
    created_at = Column(DateTime, default=datetime.datetime.utcnow)

    # Relationships
    metric = relationship("Metric", back_populates="rules")
    alerts = relationship("Alert", back_populates="rule")

class Alert(InternalBase):
    __tablename__ = "alerts"

    id = Column(Integer, primary_key=True, index=True)
    metric_id = Column(Integer, ForeignKey("metrics.id", ondelete="CASCADE"), nullable=False)
    alert_rule_id = Column(Integer, ForeignKey("alert_rules.id", ondelete="CASCADE"), nullable=False)
    trigger_value = Column(Float, nullable=False)
    message = Column(String, nullable=False)
    is_cleared = Column(Boolean, default=False)
    created_at = Column(DateTime, default=datetime.datetime.utcnow)

    # Relationships
    metric = relationship("Metric", back_populates="alerts")
    rule = relationship("AlertRule", back_populates="alerts")

class MetricHistory(InternalBase):
    __tablename__ = "metric_history"

    id = Column(Integer, primary_key=True, index=True)
    metric_id = Column(Integer, ForeignKey("metrics.id", ondelete="CASCADE"), nullable=False)
    value = Column(Float, nullable=False)
    checked_at = Column(DateTime, default=datetime.datetime.utcnow)

    # Relationships
    metric = relationship("Metric", back_populates="history")
