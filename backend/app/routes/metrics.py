from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session, joinedload
from app.core.internal_db import get_internal_db
from app.core.connection_manager import manager
from app.models import Metric, AlertRule, Alert
from app.schemas import (
    MetricCreate, MetricResponse, 
    AlertRuleCreate, AlertRuleResponse, 
    DashboardResponse, AlertResponse
)
from typing import List

router = APIRouter()

@router.post("/metrics", response_model=MetricResponse)
def create_metric(req: MetricCreate, db: Session = Depends(get_internal_db)):
    """Creates a new metric configuration to monitor."""
    # Simple validation on database connection check
    if not manager.is_connected():
        raise HTTPException(
            status_code=400, 
            detail="No target PostgreSQL database connected. Connect via /connect-db first."
        )

    if req.operation not in ["COUNT", "SUM", "AVG"]:
        raise HTTPException(status_code=400, detail="Invalid operation. Must be COUNT, SUM, or AVG.")
    
    if req.operation in ["SUM", "AVG"] and not req.column_name:
        raise HTTPException(status_code=400, detail="column_name is required for SUM and AVG operations.")

    metric = Metric(
        name=req.name,
        table_name=req.table_name,
        column_name=req.column_name,
        operation=req.operation,
        condition=req.condition
    )
    db.add(metric)
    db.commit()
    db.refresh(metric)
    return metric

@router.get("/metrics", response_model=List[MetricResponse])
def get_metrics(db: Session = Depends(get_internal_db)):
    """Lists all configured metrics along with their active rules."""
    return db.query(Metric).options(joinedload(Metric.rules)).all()

@router.post("/metrics/{metric_id}/rules", response_model=AlertRuleResponse)
def create_alert_rule(metric_id: int, req: AlertRuleCreate, db: Session = Depends(get_internal_db)):
    """Attaches an alert rule configuration to a metric."""
    metric = db.query(Metric).filter(Metric.id == metric_id).first()
    if not metric:
        raise HTTPException(status_code=404, detail=f"Metric with ID {metric_id} not found.")

    if req.rule_type not in ["ABOVE", "BELOW", "CHANGED"]:
        raise HTTPException(status_code=400, detail="Invalid rule type. Must be ABOVE, BELOW, or CHANGED.")

    if req.rule_type in ["ABOVE", "BELOW"] and req.threshold_value is None:
        raise HTTPException(status_code=400, detail="threshold_value is required for ABOVE and BELOW rules.")

    rule = AlertRule(
        metric_id=metric_id,
        rule_type=req.rule_type,
        threshold_value=req.threshold_value
    )
    db.add(rule)
    db.commit()
    db.refresh(rule)
    return rule

@router.get("/dashboard", response_model=DashboardResponse)
def get_dashboard(db: Session = Depends(get_internal_db)):
    """Returns the unified dashboard summary containing all metrics and active (uncleared) alerts."""
    metrics = db.query(Metric).options(joinedload(Metric.rules)).all()
    
    alerts_query = (
        db.query(Alert, Metric, AlertRule)
        .join(Metric, Alert.metric_id == Metric.id)
        .join(AlertRule, Alert.alert_rule_id == AlertRule.id)
        .filter(Alert.is_cleared == False)
        .all()
    )
    
    active_alerts = []
    for alert, metric, rule in alerts_query:
        active_alerts.append(AlertResponse(
            id=alert.id,
            metric_id=alert.metric_id,
            alert_rule_id=alert.alert_rule_id,
            trigger_value=alert.trigger_value,
            message=alert.message,
            is_cleared=alert.is_cleared,
            created_at=alert.created_at,
            table_name=metric.table_name,
            metric_name=metric.name,
            operation=metric.operation,
            column_name=metric.column_name,
            condition=metric.condition,
            rule_type=rule.rule_type,
            threshold_value=rule.threshold_value
        ))
    
    return DashboardResponse(
        connected_db=manager.get_active_db(),
        metrics=metrics,
        active_alerts=active_alerts
    )

@router.post("/alerts/{alert_id}/clear")
def clear_alert(alert_id: int, db: Session = Depends(get_internal_db)):
    """Clears/acknowledges an active alert."""
    alert = db.query(Alert).filter(Alert.id == alert_id).first()
    if not alert:
        raise HTTPException(status_code=404, detail="Alert not found.")
    alert.is_cleared = True
    db.commit()
    return {"success": True, "message": "Alert marked as cleared successfully."}

@router.delete("/metrics/{metric_id}")
def delete_metric(metric_id: int, db: Session = Depends(get_internal_db)):
    """Deletes a metric config and all its associated rules and alerts."""
    metric = db.query(Metric).filter(Metric.id == metric_id).first()
    if not metric:
        raise HTTPException(status_code=404, detail="Metric not found.")
    
    try:
        db.delete(metric)
        db.commit()
        return {"success": True, "message": f"Metric '{metric.name}' deleted successfully."}
    except Exception as e:
        db.rollback()
        raise HTTPException(status_code=500, detail=f"Failed to delete metric: {str(e)}")
